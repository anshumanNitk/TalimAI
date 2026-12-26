/**
 * Small API client for the Talim FastAPI backend.
 *
 * The backend URL is configurable via NEXT_PUBLIC_API_URL (default localhost:8000).
 * No secrets live here — the Sarvam key stays on the server.
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://127.0.0.1:8000'

/** Stable demo learner id until real auth exists. */
export const DEMO_USER_ID = 'demo-user'

function headers(userId: string = DEMO_USER_ID): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'X-User-Id': userId,
  }
}

async function request<T>(path: string, init?: RequestInit, userId?: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...headers(userId), ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body?.detail ?? detail
    } catch {
      /* ignore */
    }
    throw new Error(`API ${res.status}: ${detail}`)
  }
  return (await res.json()) as T
}

export interface OnboardingPayload {
  name: string
  avatar?: string | null
  level?: string | null
  goal?: string | null
  track: 'kannada' | 'maths' | 'coding' | 'public_speaking'
  description?: string
  original_problem?: string | null
  preferred_language?: string
}

export interface TeacherTurnPayload {
  session_id: string
  message: string
  language?: string
  stage?: string
  module_id?: string | null
  subtopic_id?: string | null
  gym_id?: string | null
  situation_id?: string | null
  assessment_id?: string | null
  assessment_active?: boolean
}

export interface TeacherTurnResponse {
  kind: string
  text?: string
  board?: unknown[]
  ui_action?: { tool_id: string; action: string; config?: Record<string, unknown> } | null
  question?: string | null
  metadata?: Record<string, unknown>
}

export const api = {
  health: () => request<{ status: string; sarvam_configured: boolean }>('/health'),

  saveOnboarding: (payload: OnboardingPayload, userId?: string) =>
    request<{ saved: boolean; domain: string; original_problem_id: string | null }>(
      '/api/onboarding',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  getProfile: (userId?: string) =>
    request<{ profile: unknown; original_problem: unknown }>('/api/profile', undefined, userId),

  createPlan: (
    payload: {
      domain: string
      topic: string
      goal: string
      original_problem_id?: string | null
      original_problem_description?: string | null
      experience_level?: string | null
    },
    userId?: string,
  ) =>
    request<Record<string, unknown>>(
      '/api/plan',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  getPlan: (userId?: string) =>
    request<{ curriculum: unknown }>('/api/plan', undefined, userId),

  teacherTurn: (payload: TeacherTurnPayload, userId?: string) =>
    request<TeacherTurnResponse>(
      '/api/teacher/turn',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  generateLesson: (
    payload: { module_id?: string | null; module_name?: string | null; language?: string },
    userId?: string,
  ) =>
    request<{
      title: string
      module_tag: string
      segments: {
        sage: string
        blocks: { kind: string; text?: string | null; items?: string[] }[]
      }[]
    }>('/api/lesson', { method: 'POST', body: JSON.stringify(payload) }, userId),

  createAttempt: (
    payload: { assessment_id: string; stage?: string; gym_id?: string | null; situation_id?: string | null },
    userId?: string,
  ) =>
    request<{ attempt_id: string; status: string }>(
      '/api/attempts',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  submitAttempt: (
    attemptId: string,
    payload: {
      answers: {
        assessment_item_id: string
        response_type?: string
        text_response?: string | null
        structured_response?: Record<string, unknown>
        hints_used?: number
      }[]
      hints_used?: number
      retries?: number
    },
    userId?: string,
  ) =>
    request<Record<string, unknown>>(
      `/api/attempts/${attemptId}/submit`,
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  getScorecard: (attemptId: string, userId?: string) =>
    request<{ scorecard: unknown }>(`/api/attempts/${attemptId}/scorecard`, undefined, userId),

  getProgress: (userId?: string) =>
    request<{
      gyms: unknown[]
      badges: unknown[]
      mastery: unknown[]
      championship: unknown
    }>('/api/progress', undefined, userId),

  getChampionshipReport: (userId?: string) =>
    request<{ championship: unknown; comparison: Record<string, unknown> }>(
      '/api/championship/report',
      undefined,
      userId,
    ),

  /** Transcribe recorded audio with Saaras v4. */
  transcribe: async (audio: Blob, languageCode?: string, userId?: string) => {
    const form = new FormData()
    form.append('file', audio, 'audio.webm')
    const qs = languageCode ? `?language_code=${encodeURIComponent(languageCode)}` : ''
    const res = await fetch(`${API_BASE}/api/voice/transcribe${qs}`, {
      method: 'POST',
      headers: { 'X-User-Id': userId ?? DEMO_USER_ID },
      body: form,
    })
    if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`)
    return (await res.json()) as { transcript: string; language_code?: string }
  },

  /** Synthesize Sage's reply with Bulbul v4 Flash; returns an audio_ref. */
  speak: (text: string, languageCode?: string, userId?: string) =>
    request<{ audio_ref: string }>(
      '/api/voice/speak',
      {
        method: 'POST',
        body: JSON.stringify({ text, language_code: languageCode }),
      },
      userId,
    ),

  /** URL for a generated audio artifact. */
  audioUrl: (audioRef: string) => `${API_BASE}/api/voice/${audioRef}`,
}
