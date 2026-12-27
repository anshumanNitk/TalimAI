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

/** Start recording from the microphone. Throws if permission is denied. */
export async function startRecording(): Promise<Recorder> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone not available in this browser.')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const chunks: BlobPart[] = []
  const recorder = new MediaRecorder(stream)
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  recorder.start()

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
export function playAudio(url: string, onEnded?: () => void): () => void {
  const audio = new Audio(url)
  if (onEnded) audio.onended = onEnded
  void audio.play().catch(() => {
    /* autoplay may be blocked; caller can retry on user gesture */
  })
  return () => {
    audio.onended = null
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
