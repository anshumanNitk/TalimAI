'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Clock, Mic, RotateCcw, SendHorizontal, Trophy, X } from 'lucide-react'
import type { Profile } from '@/lib/academy-data'
import type { GymDefinitionView, GymSituation } from '@/lib/api'
import { Equalizer, Panel, PixelButton, SectionLabel, Tag } from '@/components/kit'
import { LanguageSelect } from '@/components/language-select'
import { QuadraticPlot, formatQuadratic } from '@/components/quadratic-plot'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { startLiveVoice, streamSpeak, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

function formatTime(totalSeconds: number) {
  const m = Math.floor(Math.max(0, totalSeconds) / 60)
  const s = Math.max(0, totalSeconds) % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

let messageSeq = 0
function nextId() {
  messageSeq += 1
  return `m${messageSeq}`
}

interface ChatMessage {
  id: string
  role: 'npc' | 'learner'
  text: string
}

/** Fallback opening line when the Teacher agent is unreachable. */
function localOpener(situation: GymSituation) {
  return situation.scenario?.trim() || situation.task?.trim() || situation.title
}

/** Which interaction the situation's playground calls for. */
type GymMode = 'coding' | 'maths' | 'conversation'

function gymMode(situation: GymSituation): GymMode {
  const t = situation.playground?.playground_type ?? 'general'
  if (t === 'coding_editor') return 'coding'
  if (t === 'math_graphical' || t === 'math_numerical') return 'maths'
  return 'conversation'
}

/** Read numeric coefficients from a situation's initial_data (with safe defaults). */
function readCoeffs(situation: GymSituation): { a: number; b: number; c: number } {
  const data = situation.playground?.initial_data ?? {}
  const num = (key: string, fallback: number) => {
    const v = data[key]
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback
  }
  return { a: num('a', 1), b: num('b', 0), c: num('c', -4) }
}

interface NpcPersona {
  name: string
  role: string
  portrait: string
}

/**
 * Derive the NPC persona for a situation from its own scenario/title, so the
 * "Order Food" tab shows the waiter (Suresh) and "Ride Auto" shows the driver
 * (Ravi) — never Sage's portrait and never the wrong scene.
 */
function npcFor(situation: GymSituation): NpcPersona {
  const data = situation.playground?.initial_data ?? {}
  const explicitName = typeof data.npc_name === 'string' ? data.npc_name : null
  const explicitRole = typeof data.npc_role === 'string' ? data.npc_role : null
  const explicitPortrait = typeof data.npc_portrait === 'string' ? data.npc_portrait : null

  const haystack = `${situation.title} ${situation.scenario} ${situation.task}`.toLowerCase()

  if (/(auto|taxi|cab|driver|ride|majestic|fare)/.test(haystack)) {
    return {
      name: explicitName ?? 'Ravi',
      role: explicitRole ?? 'Auto driver · Bengaluru',
      portrait: explicitPortrait ?? '/portraits/ravi.png',
    }
  }
  if (/(food|eat|order|restaurant|darshini|waiter|coffee|tiffin|meal|menu|bill)/.test(haystack)) {
    return {
      name: explicitName ?? 'Suresh',
      role: explicitRole ?? 'Waiter · Darshini',
      portrait: explicitPortrait ?? '/portraits/suresh.png',
    }
  }
  if (/(interview|present|speech|audience|talk|stage)/.test(haystack)) {
    return {
      name: explicitName ?? 'Meera',
      role: explicitRole ?? 'Interviewer',
      portrait: explicitPortrait ?? '/portraits/ravi.png',
    }
  }
  return {
    name: explicitName ?? 'Suresh',
    role: explicitRole ?? 'Local guide',
    portrait: explicitPortrait ?? '/portraits/suresh.png',
  }
}

interface GymSituationViewProps {
  gym: GymDefinitionView
  profile: Pick<Profile, 'name' | 'avatar'>
  onExit: () => void
  onCleared: (gymId: string) => void
}

/**
 * Renders a backend-generated Gym as a live, spoken situation: the NPC (played
 * by the Teacher agent) opens the scene, reacts to what the learner says and
 * keeps the conversation going — like an interview or role-play rather than a
 * form. Private evaluation data is never sent to the browser.
 */
export function GymSituationView({ gym, profile, onExit, onCleared }: GymSituationViewProps) {
  const [situationIndex, setSituationIndex] = useState(0)
  const [input, setInput] = useState('')
  const [micOn, setMicOn] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [answers, setAnswers] = useState<string[]>([])
  const [npcThinking, setNpcThinking] = useState(false)
  const [finished, setFinished] = useState(false)
  const [showScorecard, setShowScorecard] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(
    gym.situations[0]?.assessment?.time_limit_seconds ?? 180,
  )
  const [backendScore, setBackendScore] = useState<{
    percentage: number
    verdict: string
    remarks?: string
    badgeAwarded?: boolean
    gymCleared?: boolean
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [restartNonce, setRestartNonce] = useState(0)
  const [code, setCode] = useState('')
  const [mathGuess, setMathGuess] = useState<[number, number] | null>(null)
  const [mathRevealed, setMathRevealed] = useState(false)
  const recorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const sessionIdRef = useRef(`gym-${Math.random().toString(36).slice(2, 10)}`)
  const stopAudioRef = useRef<(() => void) | null>(null)
  const startedKeyRef = useRef<string>('')
  const transcriptRef = useRef<HTMLDivElement | null>(null)

  const situation: GymSituation | undefined = gym.situations[situationIndex]
  const assessment = situation?.assessment ?? null
  const timerSeconds = assessment?.time_limit_seconds ?? 180
  const situationKey = situation ? `${gym.id}:${situation.id}:${restartNonce}` : ''
  const mode: GymMode = situation ? gymMode(situation) : 'conversation'
  const coeffs = situation ? readCoeffs(situation) : { a: 1, b: 0, c: -4 }
  const mathTip = { x: -coeffs.b / (2 * coeffs.a), y: coeffs.c - (coeffs.b * coeffs.b) / (4 * coeffs.a) }
  const npc = situation ? npcFor(situation) : { name: 'Guide', role: 'Local guide', portrait: '/portraits/suresh.png' }

  // Seed the code editor from the situation's starter code when it changes.
  useEffect(() => {
    if (!situation) return
    const starter = situation.playground?.initial_data?.starter_code
    setCode(typeof starter === 'string' ? starter : '')
    setMathGuess(null)
    setMathRevealed(false)
  }, [situation])

  useEffect(() => {
    setSecondsLeft(timerSeconds)
  }, [timerSeconds])

  useEffect(() => {
    if (finished) return
    if (secondsLeft <= 0) {
      endRound()
      return
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, finished])

  // Stop any NPC speech when the view unmounts.
  useEffect(() => {
    return () => {
      stopAudioRef.current?.()
      voiceAbortRef.current?.abort()
      recorderRef.current?.cancel()
    }
  }, [])

  // Keep the newest message in view.
  useEffect(() => {
    const el = transcriptRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, npcThinking])

  const speakNpc = useCallback((text: string) => {
    stopAudioRef.current?.()
    const handle = streamSpeak({
      text,
      languageCode: getStoredLanguage(),
      onError: () => {
        /* speech is a nice-to-have; the text is already on screen */
      },
    })
    stopAudioRef.current = () => handle.stop()
  }, [])

  const pushNpc = useCallback(
    (text: string, displayText?: string) => {
      setMessages((prev) => [...prev, { id: nextId(), role: 'npc', text: displayText || text }])
      speakNpc(text)
    },
    [speakNpc],
  )

  const startConversation = useCallback(async () => {
    if (!situation) return
    setMessages([])
    setNpcThinking(true)
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message:
          'Begin the situation now. Greet me in character and ask your first question.',
        language: getStoredLanguage(),
        stage: 'gym',
        gym_id: gym.id,
        situation_id: situation.id,
      })
      const text = res.text?.trim()
      pushNpc(text || localOpener(situation), res.display_text?.trim())
    } catch {
      pushNpc(localOpener(situation))
    } finally {
      setNpcThinking(false)
    }
  }, [gym.id, situation, pushNpc])

  // Open the scene once per situation.
  useEffect(() => {
    if (!situation || !situationKey) return
    if (startedKeyRef.current === situationKey) return
    startedKeyRef.current = situationKey
    void startConversation()
  }, [situationKey, situation, startConversation])

  function endRound() {
    voiceAbortRef.current?.abort()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setMicOn(false)
    stopAudioRef.current?.()
    setFinished(true)
    setShowScorecard(true)
    void submitAttempt()
  }

  async function submitAttempt() {
    if (!situation || !assessment) return
    setSubmitting(true)
    try {
      const attempt = await api.createAttempt({
        assessment_id: assessment.id,
        stage: 'gym',
        gym_id: gym.id,
        situation_id: situation.id,
      })
      // Build the answer list from the domain-specific interaction.
      const collected: { response_type: string; text_response: string }[] = []
      if (mode === 'coding') {
        collected.push({ response_type: 'code', text_response: code })
      } else if (mode === 'maths') {
        collected.push({
          response_type: 'numeric',
          text_response: mathGuess ? `${mathGuess[0]}, ${mathGuess[1]}` : '',
        })
      } else {
        for (const text of answers) collected.push({ response_type: 'text', text_response: text })
      }
      const result = await api.submitAttempt(attempt.attempt_id, {
        answers: collected.map((a, i) => ({
          assessment_item_id: assessment.items[i]?.id ?? `answer-${i}`,
          response_type: a.response_type,
          text_response: a.text_response,
        })),
        hints_used: 0,
      })
      const progression = (result.progression ?? {}) as {
        badge_awarded?: boolean
        gym_cleared?: boolean
      }
      const sc = await api.getScorecard(attempt.attempt_id)
      const card = sc.scorecard as
        | { percentage?: number; verdict?: string; remarks?: string }
        | null
      if (card && typeof card.percentage === 'number') {
        setBackendScore({
          percentage: card.percentage,
          verdict: card.verdict ?? 'partial',
          remarks: card.remarks,
          badgeAwarded: progression.badge_awarded,
          gymCleared: progression.gym_cleared,
        })
      }
    } catch {
      /* backend offline — the local state still shows */
    } finally {
      setSubmitting(false)
    }
  }

  async function send(raw?: string) {
    const text = (raw ?? input).trim()
    if (!text || finished || npcThinking) return
    setInput('')
    setMicOn(false)
    setMessages((prev) => [...prev, { id: nextId(), role: 'learner', text }])
    setAnswers((prev) => [...prev, text])
    setNpcThinking(true)
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: text,
        language: getStoredLanguage(),
        stage: 'gym',
        gym_id: gym.id,
        situation_id: situation?.id,
      })
      const reply = res.text?.trim()
      if (reply) pushNpc(reply, res.display_text?.trim())
    } catch {
      /* backend offline — the answer is still recorded locally */
    } finally {
      setNpcThinking(false)
    }
  }

  async function toggleVoice() {
    if (finished || voiceBusy || npcThinking) return
    if (micOn) {
      recorderRef.current?.stop()
      return
    }
    setVoiceBusy(true)
    setVoiceError(null)
    stopAudioRef.current?.()
    const controller = new AbortController()
    voiceAbortRef.current = controller
    try {
      recorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: getStoredLanguage(),
        onCapturing: () => setMicOn(true),
        onPartial: setInput,
        onProcessing: () => { setMicOn(false); setVoiceBusy(true) },
        onFinal: (text) => {
          recorderRef.current = null
          setMicOn(false)
          setVoiceBusy(false)
          if (text.trim()) void send(text)
          else setVoiceError('I could not hear that. Please try again.')
        },
        onError: (message) => { recorderRef.current = null; setMicOn(false); setVoiceBusy(false); setVoiceError(message) },
      })
      setMicOn(true)
    } catch {
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  function replay() {
    voiceAbortRef.current?.abort()
    recorderRef.current?.cancel()
    recorderRef.current = null
    stopAudioRef.current?.()
    setMessages([])
    setAnswers([])
    setInput('')
    setMicOn(false)
    setBackendScore(null)
    setFinished(false)
    setShowScorecard(false)
    setSecondsLeft(timerSeconds)
    setMathGuess(null)
    setMathRevealed(false)
    const starter = situation?.playground?.initial_data?.starter_code
    setCode(typeof starter === 'string' ? starter : '')
    startedKeyRef.current = ''
    sessionIdRef.current = `gym-${Math.random().toString(36).slice(2, 10)}`
    // Bump the nonce so the opening effect re-runs and re-opens the scene.
    setRestartNonce((n) => n + 1)
  }

  const passed = backendScore ? backendScore.verdict === 'pass' : false

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-screen">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/darshini.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover md:opacity-45 md:blur-[2px]"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-screen/80 via-screen/10 to-screen/85"
        aria-hidden="true"
      />

      {/* HUD */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Back to the map">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Map</span>
          </PixelButton>
          <span className="truncate border-2 border-border bg-surface/90 px-2.5 py-1.5 font-display text-[10px] tracking-[0.1em] text-foreground uppercase backdrop-blur-sm">
            Gym {String(gym.order).padStart(2, '0')} <span className="text-muted">· {gym.title}</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <LanguageSelect className="hidden sm:inline-flex" />
          <div
            role="timer"
            aria-label={`Situation time left: ${formatTime(secondsLeft)}`}
            className={cn(
              'flex h-9 shrink-0 items-center gap-2 border-2 bg-surface/90 px-2.5 backdrop-blur-sm',
              secondsLeft <= 30 && !finished
                ? 'border-destructive text-destructive'
                : 'border-border-strong text-foreground',
            )}
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span className="font-display text-[14px] tracking-wider tabular-nums">{formatTime(secondsLeft)}</span>
          </div>
        </div>
      </header>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-3 pb-4 md:px-5">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          {/* Gym header */}
          <div className="border-2 border-primary bg-screen/70 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>Gym {String(gym.order).padStart(2, '0')}</SectionLabel>
              {gym.progress.badge_awarded ? (
                <Tag tone="accent">
                  <Trophy className="size-3" aria-hidden="true" />
                  Badge earned
                </Tag>
              ) : gym.cleared ? (
                <Tag tone="accent">Cleared</Tag>
              ) : gym.unlocked ? (
                <Tag tone="primary">Open</Tag>
              ) : (
                <Tag tone="muted">Locked</Tag>
              )}
            </div>
            <h1 className="mt-2 font-display text-lg leading-relaxed text-chalk uppercase">{gym.title}</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-chalk/75">{gym.description}</p>
            {gym.badge && (
              <p className="mt-2 font-display text-[9px] tracking-[0.12em] text-primary uppercase">
                Badge · {gym.badge.name}
              </p>
            )}
          </div>

          {/* Situation selector */}
          {gym.situations.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {gym.situations.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSituationIndex(i)
                    replay()
                  }}
                  className={cn(
                    'cursor-pointer border-2 px-3 py-1.5 font-display text-[9px] tracking-[0.1em] uppercase transition-colors',
                    i === situationIndex
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border-strong bg-surface/80 text-foreground hover:border-primary',
                  )}
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}

          {!situation ? (
            <Panel className="p-6 text-center">
              <p className="font-display text-[11px] tracking-[0.1em] text-muted uppercase">
                This Gym has no situations yet.
              </p>
            </Panel>
          ) : (
            <>
              {/* Scene brief — compact context, not a form */}
              <Panel className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <SectionLabel>Scene</SectionLabel>
                  <Tag tone="muted">{situation.difficulty}</Tag>
                </div>
                <h2 className="mt-2 font-display text-[13px] leading-relaxed text-foreground uppercase">
                  {situation.title}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{situation.scenario}</p>
                <div className="mt-3 border-l-4 border-primary bg-background px-3 py-2">
                  <p className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Your goal</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-foreground">{situation.task}</p>
                </div>
                {assessment && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t-2 border-dashed border-border pt-3">
                    <Tag tone="muted">Pass {Math.round(assessment.pass_score * 100)}%</Tag>
                    <Tag tone="muted">Max hints {assessment.max_hints}</Tag>
                    {assessment.time_limit_seconds && (
                      <Tag tone="muted">{assessment.time_limit_seconds}s</Tag>
                    )}
                  </div>
                )}
              </Panel>

              {/* Domain-specific interaction */}
              {!finished && mode === 'coding' && (
                <Panel className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <SectionLabel>Code editor</SectionLabel>
                    <Tag tone="primary">Coding gym</Tag>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">
                    Write your solution below. Sage will review it when you finish.
                  </p>
                  <label htmlFor="gym-code" className="sr-only">
                    Your code
                  </label>
                  <textarea
                    id="gym-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    rows={10}
                    spellCheck={false}
                    placeholder="Write your code here…"
                    className="mt-3 w-full resize-y border-2 border-border-strong bg-screen p-3 font-mono text-[13px] leading-relaxed text-chalk placeholder:text-muted focus:border-primary focus:outline-none"
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PixelButton size="sm" onClick={endRound} disabled={!code.trim()}>
                      <Check className="size-3.5" aria-hidden="true" />
                      Submit solution
                    </PixelButton>
                    <PixelButton variant="ghost" size="sm" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Restart
                    </PixelButton>
                  </div>
                </Panel>
              )}

              {!finished && mode === 'maths' && (
                <Panel className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <SectionLabel>Graph board</SectionLabel>
                    <Tag tone="primary">Maths gym</Tag>
                  </div>
                  <p className="mt-2 font-display text-lg leading-relaxed text-primary">
                    {formatQuadratic(coeffs.a, coeffs.b, coeffs.c)}
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">
                    {mathRevealed
                      ? `The turning point is (${mathTip.x}, ${mathTip.y}).`
                      : 'Tap the grid where you think the turning point sits.'}
                  </p>
                  <div className="mt-3">
                    <QuadraticPlot
                      a={coeffs.a}
                      b={coeffs.b}
                      c={coeffs.c}
                      extra={null}
                      guess={mathGuess}
                      picking={!mathRevealed}
                      onPick={(x, y) => {
                        if (!mathRevealed) setMathGuess([x, y])
                      }}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PixelButton
                      size="sm"
                      onClick={() => setMathRevealed(true)}
                      disabled={!mathGuess || mathRevealed}
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      Check answer
                    </PixelButton>
                    <PixelButton size="sm" onClick={endRound} disabled={!mathGuess}>
                      Finish situation
                    </PixelButton>
                    <PixelButton variant="ghost" size="sm" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Restart
                    </PixelButton>
                  </div>
                </Panel>
              )}

              {/* Live conversation */}
              {!finished && mode === 'conversation' && (
                <Panel className="flex min-h-0 flex-col p-0">
                  <div className="flex items-center gap-2.5 border-b-2 border-border bg-surface-2 px-4 py-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={npc.portrait}
                      alt=""
                      width={56}
                      height={56}
                      className="pixelated size-10 shrink-0 border-2 border-primary object-cover"
                    />
                    <div className="min-w-0">
                      <SectionLabel>{npc.name}</SectionLabel>
                      <p className="mt-0.5 truncate text-[12px] leading-relaxed text-muted">
                        {npc.role} · {npcThinking ? 'responding…' : 'reply naturally — type or speak'}
                      </p>
                    </div>
                  </div>

                  <div
                    ref={transcriptRef}
                    className="flex max-h-[46vh] min-h-[220px] flex-col gap-3 overflow-y-auto px-4 py-4"
                    aria-live="polite"
                  >
                    {messages.map((msg) =>
                      msg.role === 'npc' ? (
                        <div key={msg.id} className="flex items-start gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={npc.portrait}
                            alt=""
                            width={56}
                            height={56}
                            className="pixelated size-10 shrink-0 border-2 border-primary object-cover"
                          />
                          <div className="min-w-0 max-w-[85%] border-2 border-border-strong bg-surface px-3 py-2">
                            <p className="font-display text-[8px] tracking-[0.14em] text-primary uppercase">
                              {npc.name} · {npc.role}
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-foreground">{msg.text}</p>
                          </div>
                        </div>
                      ) : (
                        <div key={msg.id} className="flex justify-end">
                          <div className="min-w-0 max-w-[85%] border-2 border-accent/60 bg-background px-3 py-2">
                            <p className="font-display text-[8px] tracking-[0.14em] text-accent uppercase">
                              {profile.name}
                            </p>
                            <p className="mt-1 text-[13px] leading-relaxed text-foreground">{msg.text}</p>
                          </div>
                        </div>
                      ),
                    )}

                    {npcThinking && (
                      <div className="flex items-start gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={npc.portrait}
                          alt=""
                          width={56}
                          height={56}
                          className="pixelated size-10 shrink-0 border-2 border-primary object-cover"
                        />
                        <div className="flex items-center gap-1.5 border-2 border-border-strong bg-surface px-3 py-2.5">
                          {[0, 1, 2].map((i) => (
                            <span
                              key={i}
                              className="size-1.5 animate-blink bg-primary"
                              style={{ animationDelay: `${i * 160}ms` }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void send()
                    }}
                    className="flex items-center gap-1.5 border-t-2 border-border bg-background p-2"
                  >
                    <label htmlFor="gym-situation-reply" className="sr-only">
                      Your reply
                    </label>
                    <input
                      id="gym-situation-reply"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={micOn ? 'Listening…' : 'Say your reply…'}
                      className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void toggleVoice()}
                      disabled={voiceBusy || npcThinking}
                      aria-label={micOn ? 'Stop voice input' : 'Speak your reply'}
                      aria-pressed={micOn}
                      className={cn(
                        'flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 transition-colors',
                        micOn
                          ? 'border-accent bg-accent text-accent-foreground'
                          : 'border-border-strong bg-surface text-foreground hover:border-accent hover:text-accent',
                      )}
                    >
                      {micOn ? (
                        <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" />
                      ) : (
                        <Mic className="size-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="submit"
                      disabled={!input.trim() || npcThinking || voiceBusy || micOn}
                      aria-label="Send your reply"
                      className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground disabled:pointer-events-none disabled:opacity-40"
                    >
                      <SendHorizontal className="size-4" aria-hidden="true" />
                    </button>
                  </form>
                  {(voiceBusy || micOn || voiceError) && (
                    <p role="status" className="px-4 pb-2 text-xs text-muted">
                      {voiceError || (micOn ? 'Listening — stop speaking when finished.' : 'Connecting or processing…')}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 border-t-2 border-border px-4 py-3">
                    <PixelButton size="sm" onClick={endRound} disabled={answers.length === 0}>
                      <Check className="size-3.5" aria-hidden="true" />
                      Finish situation
                    </PixelButton>
                    <PixelButton variant="ghost" size="sm" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Restart
                    </PixelButton>
                  </div>
                </Panel>
              )}

              {finished && (
                <Panel className="p-4">
                  <div className="flex items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={npc.portrait}
                      alt=""
                      width={56}
                      height={56}
                      className="pixelated size-10 shrink-0 border-2 border-primary object-cover"
                    />
                    <div>
                      <SectionLabel>{npc.name}</SectionLabel>
                      <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                        {submitting ? 'Checking how you handled it…' : 'Here is how you handled it.'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <PixelButton size="sm" onClick={() => setShowScorecard(true)}>
                      See scorecard
                    </PixelButton>
                    <PixelButton variant="ghost" size="sm" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Try again
                    </PixelButton>
                  </div>
                </Panel>
              )}
            </>
          )}
        </div>
      </main>

      {/* Scorecard */}
      {showScorecard && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gym-scorecard-title"
        >
          <div className="animate-rise my-auto w-full max-w-lg">
            <Panel className="overflow-hidden p-0">
              <div className="flex items-start justify-between gap-3 border-b-2 border-border bg-surface-2 px-5 py-4">
                <div>
                  <SectionLabel>Gym {String(gym.order).padStart(2, '0')} · Situation</SectionLabel>
                  <h2 id="gym-scorecard-title" className="mt-2 font-display text-base leading-relaxed text-foreground uppercase">
                    {passed ? 'Situation cleared' : 'Situation ended'}
                  </h2>
                  <p className="mt-1 text-xs text-muted">{situation?.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScorecard(false)}
                  aria-label="Close scorecard"
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center border-2 border-border bg-background text-muted hover:border-primary hover:text-primary"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5">
                {backendScore ? (
                  <>
                    <div className="flex items-end gap-2">
                      <span className="font-display text-4xl leading-none text-primary">
                        {Math.round(backendScore.percentage)}%
                      </span>
                      <span className="mb-1 font-display text-[10px] tracking-[0.14em] text-muted uppercase">
                        {backendScore.verdict}
                      </span>
                    </div>
                    {backendScore.remarks && (
                      <p className="mt-3 text-[13px] leading-relaxed text-muted">{backendScore.remarks}</p>
                    )}
                    {backendScore.badgeAwarded && (
                      <p className="mt-2 text-[12px] leading-relaxed text-accent">
                        Badge awarded · Gym cleared
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] leading-relaxed text-muted">
                    {submitting ? 'Evaluating your attempt…' : 'No scorecard available yet.'}
                  </p>
                )}
                <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                  {passed ? (
                    <PixelButton size="lg" className="flex-1" onClick={() => onCleared(gym.id)}>
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      Back to the map
                    </PixelButton>
                  ) : (
                    <PixelButton size="lg" className="flex-1" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Replay situation
                    </PixelButton>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
