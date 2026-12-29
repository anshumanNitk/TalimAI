/**
 * Browser voice helpers: microphone recording and audio playback.
 *
 * Recording uses MediaRecorder (push-to-talk). Transcription and synthesis
 * happen on the backend (Sarvam Saaras v4 / Bulbul v4 Flash) — no API keys
 * ever reach the browser.
 */

import { wsBase } from '@/lib/api-config'

export type VoiceState = 'idle' | 'listening' | 'transcribing' | 'speaking' | 'error'

export interface Recorder {
  stop: () => Promise<Blob>
  cancel: () => void
}

export interface LiveVoice {
  stop: () => void
  cancel: () => void
}

// After a learner has explicitly used the mic, keep its track disabled and
// disconnected briefly so a follow-up turn can reuse the open device. No
// audio is captured or sent while the track is disabled.
const MIC_READY_MS = 20_000
let idleMicrophone: MediaStream | null = null
let idleMicrophoneTimer: ReturnType<typeof setTimeout> | null = null
let idleEventsInstalled = false
const micReadyListeners = new Set<() => void>()

function notifyMicReady() {
  micReadyListeners.forEach((listener) => listener())
}

export function isMicrophoneReady(): boolean {
  return idleMicrophone !== null
}

export function subscribeMicrophoneReady(listener: () => void): () => void {
  micReadyListeners.add(listener)
  return () => { micReadyListeners.delete(listener) }
}

/** Release the disabled, idle device; active recording has its own cleanup. */
export function releaseIdleMicrophone(): void {
  if (idleMicrophoneTimer) clearTimeout(idleMicrophoneTimer)
  idleMicrophoneTimer = null
  const previous = idleMicrophone
  idleMicrophone = null
  previous?.getTracks().forEach((track) => track.stop())
  if (previous) notifyMicReady()
}

function keepMicrophoneReady(stream: MediaStream): void {
  if (
    !stream.getTracks().some((track) => track.readyState === 'live') ||
    (typeof document !== 'undefined' && document.visibilityState === 'hidden')
  ) {
    stream.getTracks().forEach((track) => track.stop())
    return
  }
  releaseIdleMicrophone()
  stream.getTracks().forEach((track) => { track.enabled = false })
  idleMicrophone = stream
  idleMicrophoneTimer = setTimeout(releaseIdleMicrophone, MIC_READY_MS)
  if (!idleEventsInstalled && typeof document !== 'undefined') {
    idleEventsInstalled = true
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') releaseIdleMicrophone()
    })
    window.addEventListener('pagehide', releaseIdleMicrophone)
  }
  notifyMicReady()
}

function acquireMicrophone(): Promise<MediaStream> {
  if (idleMicrophone) {
    const stream = idleMicrophone
    const tracks = stream.getTracks()
    if (tracks.length > 0 && tracks.every((track) => track.readyState === 'live')) {
      if (idleMicrophoneTimer) clearTimeout(idleMicrophoneTimer)
      idleMicrophoneTimer = null
      idleMicrophone = null
      tracks.forEach((track) => { track.enabled = true })
      notifyMicReady()
      return Promise.resolve(stream)
    }
    releaseIdleMicrophone()
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  })
}

/** Capture one utterance, showing partial words as Saaras receives audio. */
export async function startLiveVoice(options: {
  languageCode?: string
  signal?: AbortSignal
  /** Called as soon as local microphone audio is being captured. */
  onCapturing?: () => void
  onPartial: (text: string) => void
  onFinal: (text: string) => void
  onProcessing?: () => void
  onError: (message: string) => void
}): Promise<LiveVoice> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone unavailable.')
  if (options.signal?.aborted) throw new DOMException('Voice capture cancelled.', 'AbortError')
  let stream: MediaStream | null = null
  let context: AudioContext | null = null
  let socket: WebSocket | null = null
  let stopped = false
  let manualStop = false
  let processor: ScriptProcessorNode | null = null
  let timeout: ReturnType<typeof setTimeout> | null = null
  let ready = false
  const pendingAudio: ArrayBuffer[] = []
  const cleanup = (keepReady = false) => {
    if (timeout) clearTimeout(timeout)
    processor?.disconnect()
    if (stream) {
      if (keepReady) keepMicrophoneReady(stream)
      else stream.getTracks().forEach((track) => track.stop())
      stream = null
    }
    if (context && context.state !== 'closed') void context.close()
    socket?.close()
  }
  const cancel = () => { stopped = true; cleanup() }
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) throw new Error('Live microphone audio is unavailable in this browser.')
    // Start the network handshake and browser permission request together.
    context = new Ctor()
    socket = new WebSocket(`${wsBase()}/api/voice/listen`)
    const ws = socket
    const audioContext = context
    // Resume while the microphone permission/device is being acquired. Calling
    // this directly from the tap also keeps the browser's user activation.
    const audioReady = audioContext.resume()
    void audioReady.catch(() => {})
    const connection = new Promise<void>((resolve, reject) => {
      const setupTimeout = setTimeout(() => reject(new Error('Live voice connection timed out.')), 12000)
      options.signal?.addEventListener('abort', () => {
        cancel()
        if (!ready) reject(new DOMException('Voice capture cancelled.', 'AbortError'))
      }, { once: true })
      ws.onopen = () => ws.send(JSON.stringify({ language_code: options.languageCode || 'auto' }))
      ws.onerror = () => {
        if (!ready) reject(new Error('Could not connect to live voice.'))
        else if (!stopped) {
          stopped = true
          cleanup()
          options.onError('Live voice connection failed. Please try again.')
        }
      }
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data) as { event?: string; text?: string; message?: string }
        if (message.event === 'session.begin') {
          ready = true
          clearTimeout(setupTimeout)
          for (const chunk of pendingAudio) ws.send(chunk)
          pendingAudio.length = 0
          resolve()
        } else if (message.event === 'transcript.partial') {
          options.onPartial(message.text || '')
        } else if (message.event === 'vad.speech_end') {
          options.onProcessing?.()
        } else if (message.event === 'transcript.final') {
          if (stopped) return
          stopped = true
          cleanup(true)
          options.onFinal(message.text || '')
        } else if (message.event === 'error') {
          const error = new Error(message.message || 'Live transcription failed.')
          if (!ready) reject(error)
          else if (!stopped) {
            stopped = true
            cleanup()
            options.onError(error.message)
          }
        } else if (message.event === 'session.end' && !stopped) {
          stopped = true
          cleanup(true)
          options.onFinal('')
        }
      }
      ws.onclose = () => {
        clearTimeout(setupTimeout)
        if (!ready) reject(new Error('Live voice connection closed.'))
        else if (!stopped) {
          stopped = true
          cleanup()
          options.onError('Live voice connection closed. Please try again.')
        }
      }
    })
    // The permission dialog may remain open longer than the network timeout.
    // Mark early rejection handled; it is still reported when awaited below.
    void connection.catch(() => {})
    stream = await acquireMicrophone()
    if (stopped || options.signal?.aborted) throw new DOMException('Voice capture cancelled.', 'AbortError')
    await audioReady
    if (stopped || options.signal?.aborted) throw new DOMException('Voice capture cancelled.', 'AbortError')
    const input = audioContext.createMediaStreamSource(stream)
    // Smaller chunks reach the recognizer sooner and reduce the delay before
    // the first captured speech is available.
    processor = audioContext.createScriptProcessor(1024, 1, 1)
    processor.onaudioprocess = (event) => {
      if (stopped || manualStop) return
      const samples = event.inputBuffer.getChannelData(0)
      const ratio = audioContext.sampleRate / 16000
      const output = new Int16Array(Math.floor(samples.length / ratio))
      for (let i = 0; i < output.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[Math.floor(i * ratio)]))
        output[i] = value < 0 ? value * 32768 : value * 32767
      }
      if (ready && ws.readyState === WebSocket.OPEN) ws.send(output.buffer)
      else pendingAudio.push(output.buffer)
    }
    input.connect(processor)
    processor.connect(audioContext.destination)
    options.onCapturing?.()
    await connection
    if (stopped || options.signal?.aborted) throw new DOMException('Voice capture cancelled.', 'AbortError')
    timeout = setTimeout(() => {
      if (!stopped) {
        stopped = true
        cleanup()
        options.onError('No speech was detected. Tap the microphone to try again.')
      }
    }, 60000)
    return {
      stop: () => {
        if (stopped || manualStop) return
        manualStop = true
        options.onProcessing?.()
        ws.send('stop')
      },
      cancel,
    }
  } catch (error) {
    stopped = true
    cleanup()
    throw error
  }
}

/** Start recording from the microphone. Throws if permission is denied. */
export async function startRecording(): Promise<Recorder> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone not available in this browser.')
  }
  // Ask the browser for the processed speech channel. This avoids having to
  // wait for repeated, noisy recordings before the recogniser can respond.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  })
  const chunks: BlobPart[] = []
  const recorder = new MediaRecorder(stream)
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  // A small timeslice makes the final blob available immediately when the
  // learner releases the mic instead of waiting for the browser's next flush.
  recorder.start(250)

  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop())
  }

  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          cleanup()
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
        }
        recorder.stop()
      }),
    cancel: () => {
      try {
        recorder.stop()
      } catch {
        /* ignore */
      }
      cleanup()
    },
  }
}

/** Play a WAV/audio URL. Returns a stop function. */
export function playAudio(
  url: string,
  onEnded?: () => void,
  onPlaybackStart?: () => void,
): () => void {
  const audio = new Audio(url)
  if (onEnded) audio.onended = onEnded
  if (onPlaybackStart) audio.onplay = onPlaybackStart
  void audio.play().catch(() => {
    /* autoplay may be blocked; caller can retry on user gesture */
  })
  return () => {
    audio.onended = null
    audio.onplay = null
    audio.pause()
    audio.currentTime = 0
  }
}

/* ------------------------------------------------------------------ */
/* Streaming TTS playback queue                                        */
/* ------------------------------------------------------------------ */

export interface StreamSpeakOptions {
  text: string
  languageCode?: string
  /** Called when the first audio chunk starts playing. */
  onPlaybackStart?: () => void
  /** Called when all queued audio has finished playing. */
  onDone?: () => void
  /** Called if streaming fails (caller should fall back to complete-file TTS). */
  onError?: (message: string) => void
}

export interface StreamSpeakHandle {
  /** Stop playback immediately and clear pending chunks. */
  stop: () => void
}

/**
 * Stream Sage's speech from the backend WebSocket and play PCM chunks in order.
 *
 * The backend forwards raw PCM (linear16, 22050 Hz mono) from Bulbul. Chunks
 * are queued and played back-to-back through a single AudioContext so they
 * never overlap. No API key ever reaches the browser.
 */
export function streamSpeak(options: StreamSpeakOptions): StreamSpeakHandle {
  const { text, languageCode, onPlaybackStart, onDone, onError } = options
  let stopped = false
  let ws: WebSocket | null = null
  let ctx: AudioContext | null = null
  let nextStartTime = 0
  let started = false
  let pendingSources = 0
  // ``streamDone`` = the server sent its final frame. ``completed`` = we have
  // already reported completion to the caller. Keeping these separate matters:
  // setting a single flag before calling finish() made finish() return early,
  // so onDone never fired and callers fell back to a timeout.
  let streamDone = false
  let completed = false
  let doneTimer: ReturnType<typeof setTimeout> | null = null
  let firstChunkTimer: ReturnType<typeof setTimeout> | null = null

  const cleanup = () => {
    if (doneTimer) clearTimeout(doneTimer)
    if (firstChunkTimer) clearTimeout(firstChunkTimer)
    try {
      ws?.close()
    } catch {
      /* ignore */
    }
    ws = null
    try {
      void ctx?.close()
    } catch {
      /* ignore */
    }
    ctx = null
  }

  const finish = () => {
    if (completed || stopped) return
    completed = true
    cleanup()
    onDone?.()
  }

  /** Fail fast so the caller can fall back to complete-file TTS. */
  const fail = (message: string) => {
    if (stopped || started) return
    stopped = true
    cleanup()
    onError?.(message)
  }

  const scheduleChunk = (base64: string) => {
    if (stopped) return
    if (!ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) {
        onError?.('AudioContext unavailable')
        return
      }
      ctx = new Ctor()
    }
    // Browsers may start the context suspended until a user gesture.
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        /* playback will start once the learner interacts */
      })
    }
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const samples = new Int16Array(bytes.buffer)
    const buffer = ctx.createBuffer(1, samples.length, 22050)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768

    const source = ctx.createBufferSource()
    source.buffer = buffer
    // Keep Web Audio at its native, fixed rate. Explicitly setting this is
    // important when a source is scheduled after a delayed streaming chunk.
    source.playbackRate.value = 1
    source.connect(ctx.destination)
    const now = ctx.currentTime
    const startAt = Math.max(now, nextStartTime)
    nextStartTime = startAt + buffer.duration
    pendingSources += 1
    source.onended = () => {
      pendingSources -= 1
      if (pendingSources <= 0 && streamDone) finish()
    }
    source.start(startAt)
    if (!started) {
      started = true
      onPlaybackStart?.()
    }
  }

  try {
    ws = new WebSocket(`${wsBase()}/api/voice/stream`)
  } catch {
    onError?.('Could not open voice stream')
    return { stop: () => {} }
  }

  ws.onopen = () => {
    ws?.send(
      JSON.stringify({
        type: 'start',
        text,
        language_code: languageCode,
        end: true,
      }),
    )
    // If no audio arrives quickly, fall back rather than hanging silently.
    firstChunkTimer = setTimeout(() => {
      if (!started) fail('Voice stream timed out')
    }, 8000)
  }

  ws.onmessage = (event) => {
    if (stopped) return
    let msg: { type?: string; data?: string; message?: string }
    try {
      msg = JSON.parse(event.data)
    } catch {
      return
    }
    if (msg.type === 'audio' && msg.data) {
      if (firstChunkTimer) {
        clearTimeout(firstChunkTimer)
        firstChunkTimer = null
      }
      scheduleChunk(msg.data)
    } else if (msg.type === 'done') {
      streamDone = true
      // Wait for queued audio to drain before signalling completion.
      if (pendingSources <= 0) {
        finish()
      } else {
        // Safety net only: never cut off audio that is still playing. If
        // sources are still queued, re-check instead of force-finishing.
        const checkDrain = () => {
          if (stopped) return
          if (pendingSources <= 0) {
            finish()
          } else {
            doneTimer = setTimeout(checkDrain, 2000)
          }
        }
        doneTimer = setTimeout(checkDrain, 2000)
      }
    } else if (msg.type === 'error') {
      fail(msg.message ?? 'Streaming TTS failed')
    }
  }

  ws.onerror = () => {
    fail('Voice stream connection failed')
  }

  ws.onclose = () => {
    if (!stopped && !completed && pendingSources <= 0) {
      // Closed without a done frame — treat as completion if audio played.
      if (started) finish()
      else fail('Voice stream closed before audio')
    }
  }

  return {
    stop: () => {
      stopped = true
      cleanup()
    },
  }
}
