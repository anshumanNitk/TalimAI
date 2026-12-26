/**
 * Browser voice helpers: microphone recording and audio playback.
 *
 * Recording uses MediaRecorder (push-to-talk). Transcription and synthesis
 * happen on the backend (Sarvam Saaras v4 / Bulbul v4 Flash) — no API keys
 * ever reach the browser.
 */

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
export function playAudio(url: string): () => void {
  const audio = new Audio(url)
  void audio.play().catch(() => {
    /* autoplay may be blocked; caller can retry on user gesture */
  })
  return () => {
    audio.pause()
    audio.currentTime = 0
  }
}
