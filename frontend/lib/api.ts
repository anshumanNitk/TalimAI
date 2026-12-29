/**
 * Small API client for the Talim FastAPI backend.
 *
 * The backend URL is resolved at call time so the API shares the page's
 * hostname (required for the SameSite=Lax session cookie). No secrets live
 * here — the Sarvam key stays on the server.
 */

import { apiBase } from '@/lib/api-config'

/** Kept for backwards compatibility; identity now comes from the session cookie. */
export const DEMO_USER_ID = 'demo-user'

/** Resolve the backend base URL (re-exported for convenience). */
export { apiBase }

function headers(): HeadersInit {
  return { 'Content-Type': 'application/json' }
}

async function request<T>(path: string, init?: RequestInit, _userId?: string): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...headers(), ...(init?.headers ?? {}) },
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
  /** Dynamic selections from onboarding (override track defaults). */
  domain?: string | null
  topic?: string | null
  language_code?: string | null
  /** Clear an earlier journey before saving this final onboarding profile. */
  fresh_start?: boolean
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
  display_text?: string | null
  board?: unknown[]
  ui_action?: { tool_id: string; action: string; config?: Record<string, unknown> } | null
  question?: string | null
  metadata?: Record<string, unknown>
}

/* ------------------------------------------------------------------ */
/* Backend-generated curriculum + gyms                                 */
/* ------------------------------------------------------------------ */

export interface CurriculumObjective {
  id: string
  description: string
  mastery_status: 'not_started' | 'learning' | 'developing' | 'mastered'
  mastery_score: number
}

export interface CurriculumSubtopic {
  id: string
  name: string
  description: string
  recommended_playground: string
  prerequisites: string[]
  objectives: CurriculumObjective[]
}

export interface CurriculumModule {
  id: string
  name: string
  description: string
  order: number
  subtopics: CurriculumSubtopic[]
  objectives: CurriculumObjective[]
  mastery: number
  status: 'not_started' | 'in_progress' | 'completed'
}

export interface CurriculumResponse {
  curriculum: {
    id: string
    domain: string
    topic: string
    goal: string
    prerequisites: string[]
    gym_ids: string[]
    assessment_ids: string[]
    pass_criteria: Record<string, unknown>
    created_at: string
  } | null
  modules: CurriculumModule[]
  assessments: unknown[]
  progress: {
    completed_modules: string[]
    in_progress_modules: string[]
    mastery: unknown[]
  }
}

export interface PublicAssessment {
  id: string
  title: string
  stage: string
  instructions: string
  pass_score: number
  max_hints: number
  time_limit_seconds: number | null
  learning_objective_ids: string[]
  items: {
    id: string
    prompt: string
    response_type: string
    max_score: number
    learning_objective_ids: string[]
  }[]
  rubric: { id: string; name: string; weight: number; max_score: number }[]
}

export interface GymSituation {
  id: string
  gym_id: string
  title: string
  description: string
  scenario: string
  task: string
  difficulty: string
  learning_objective_ids: string[]
  assessment_id: string
  playground: {
    template_id: string
    playground_type: string
    initial_data: Record<string, unknown>
    settings: Record<string, unknown>
  }
  assessment: PublicAssessment | null
}

export interface GymDefinitionView {
  id: string
  title: string
  description: string
  order: number
  learning_objective_ids: string[]
  situation_ids: string[]
  prerequisite_gym_ids: string[]
  badge_id: string
  map_position: Record<string, number>
  badge: { id: string; name: string; description: string; image_id: string | null } | null
  situations: GymSituation[]
  progress: {
    status: 'locked' | 'unlocked' | 'in_progress' | 'cleared'
    attempt_count: number
    badge_awarded: boolean
    cleared_at: string | null
    latest_attempt_id: string | null
    best_scorecard_id: string | null
  }
  unlocked: boolean
  cleared: boolean
}

export interface ChampionshipView {
  unlocked: boolean
  completed: boolean
  completed_at: string | null
  challenge_situation_id: string | null
  assessment_id: string | null
  comparison_summary: Record<string, unknown>
  improvement_areas: string[]
  situation: {
    id: string
    title: string
    description: string
    scenario: string
    task: string
    difficulty: string
    assessment_id: string
    playground: GymSituation['playground']
    assessment: PublicAssessment | null
  } | null
}

export interface GymsResponse {
  curriculum_id?: string
  gyms: GymDefinitionView[]
  badges: unknown[]
  championship: ChampionshipView | null
}

export const api = {
  health: () => request<{ status: string; sarvam_configured: boolean }>('/health'),

  // -- auth -------------------------------------------------------------
  register: (email: string, password: string) =>
    request<{ user_id: string; email: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<{ user_id: string; email: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user_id: string; email: string | null }>('/api/auth/me'),

  /** Wipe all learner data so a refresh starts from a clean slate (demo mode). */
  resetDemo: () => request<{ ok: boolean }>('/api/reset', { method: 'POST' }),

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
      preferred_language?: string | null
      replace_existing?: boolean
    },
    userId?: string,
  ) =>
    request<Record<string, unknown> & { curriculum_view?: CurriculumResponse }>(
      '/api/plan',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  getPlan: (userId?: string) =>
    request<{ curriculum: unknown }>('/api/plan', undefined, userId),

  /** Backend-generated curriculum with subtopics, objectives and mastery. */
  getCurriculum: (userId?: string) =>
    request<CurriculumResponse>('/api/curriculum', { cache: 'no-store' }, userId),

  /** Mark an Academy module complete (updates mastery, never Gym badges). */
  completeModule: (moduleId: string, score?: number, userId?: string) =>
    request<{ ok: boolean; module_id: string; objectives_updated: string[] }>(
      `/api/curriculum/modules/${encodeURIComponent(moduleId)}/complete`,
      { method: 'POST', body: JSON.stringify({ score: score ?? null }) },
      userId,
    ),

  /** Backend-generated Gym definitions, situations, progress and badges. */
  getGyms: (userId?: string) => request<GymsResponse>('/api/gyms', { cache: 'no-store' }, userId),

  teacherTurn: (payload: TeacherTurnPayload, userId?: string) =>
    request<TeacherTurnResponse>(
      '/api/teacher/turn',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),

  generateLesson: (
    payload: {
      module_id?: string | null
      module_name?: string | null
      language?: string
      adaptation?: string | null
    },
    userId?: string,
  ) =>
    request<{
      title: string
      module_tag: string
      segments: {
        sage: string
        blocks: {
          kind: string
          text?: string | null
          items?: unknown[]
          kn?: string | null
          roman?: string | null
          en?: string | null
        }[]
      }[]
    }>('/api/lesson', { method: 'POST', body: JSON.stringify(payload) }, userId),

  /** Generate a domain-aware module test for the learner's current module. */
  generateModuleTest: (
    payload: { module_id?: string | null; module_name?: string | null; language?: string },
    userId?: string,
  ) =>
    request<{
      title: string
      module_tag: string
      questions: {
        kind: 'choice' | 'type' | 'numeric' | 'code' | 'speech'
        prompt: string
        helper?: string | null
        options?: string[]
        option_romans?: string[]
        answer_index?: number | null
        answers?: string[]
        answer_romans?: string[]
        placeholder?: string | null
        expected_value?: number | null
        tolerance?: number
        starter_code?: string | null
        language?: string | null
        sample_answer?: string | null
      }[]
    }>('/api/module-test', { method: 'POST', body: JSON.stringify(payload) }, userId),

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
  transcribe: async (audio: Blob, languageCode?: string, _userId?: string) => {
    const form = new FormData()
    form.append('file', audio, 'audio.webm')
    const qs = languageCode ? `?language_code=${encodeURIComponent(languageCode)}` : ''
    const res = await fetch(`${apiBase()}/api/voice/transcribe${qs}`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    })
    if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`)
    return (await res.json()) as { transcript: string; language_code?: string }
  },

  /** Transcribe + clean up a short recording with Sarvam Dictate. */
  dictate: async (audio: Blob, languageCode?: string, _userId?: string) => {
    const form = new FormData()
    form.append('file', audio, 'audio.webm')
    const qs = languageCode ? `?language_code=${encodeURIComponent(languageCode)}` : ''
    const res = await fetch(`${apiBase()}/api/voice/dictate${qs}`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    })
    if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`)
    return (await res.json()) as { transcript: string; text: string; language_code?: string }
  },

  /** Classify the learner's free-form goal into a domain + language (Sarvam Prism). */
  classifyIntent: (text: string, userId?: string) =>
    request<{
      domain: string
      confidence: number
      probabilities: Record<string, number>
      language_code?: string
      language_confidence?: number
    }>(
      '/api/onboarding/intent',
      { method: 'POST', body: JSON.stringify({ text }) },
      userId,
    ),

  /** Translate short text (Sarvam Translate / Mayura). */
  translate: (
    text: string,
    sourceLanguageCode = 'en-IN',
    targetLanguageCode = 'hi-IN',
    userId?: string,
  ) =>
    request<{ translated_text: string }>(
      '/api/translate',
      {
        method: 'POST',
        body: JSON.stringify({
          text,
          source_language_code: sourceLanguageCode,
          target_language_code: targetLanguageCode,
        }),
      },
      userId,
    ),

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
  audioUrl: (audioRef: string) => `${apiBase()}/api/voice/${audioRef}`,

  /** Save the full lesson conversation as study notes. */
  lessonNotes: (
    payload: {
      session_id: string
      module_id?: string | null
      module_name?: string | null
      lesson_title?: string | null
      transcript: { role: string; text: string }[]
      language_code?: string | null
    },
    userId?: string,
  ) =>
    request<{ notes: string; session_id: string; module_id: string | null; lesson_title: string | null }>(
      '/api/lesson/notes',
      { method: 'POST', body: JSON.stringify(payload) },
      userId,
    ),
}
