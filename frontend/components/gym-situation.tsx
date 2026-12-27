'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Clock, Mic, RotateCcw, SendHorizontal, Trophy, X } from 'lucide-react'
import type { Profile } from '@/lib/academy-data'
import type { GymDefinitionView, GymSituation } from '@/lib/api'
import { Equalizer, Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { LanguageSelect } from '@/components/language-select'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { startRecording, type Recorder } from '@/lib/voice'
import { cn } from '@/lib/utils'

function formatTime(totalSeconds: number) {
  const m = Math.floor(Math.max(0, totalSeconds) / 60)
  const s = Math.max(0, totalSeconds) % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

interface GymSituationViewProps {
  gym: GymDefinitionView
  profile: Pick<Profile, 'name' | 'avatar'>
  onExit: () => void
  onCleared: (gymId: string) => void
}

/**
 * Renders a backend-generated Gym: its situations, the selected situation's
 * scenario/task, playground configuration and assessment instructions.
 * Private evaluation data is never sent to the browser.
 */
export function GymSituationView({ gym, profile, onExit, onCleared }: GymSituationViewProps) {
  const [situationIndex, setSituationIndex] = useState(0)
  const [input, setInput] = useState('')
  const [micOn, setMicOn] = useState(false)
  const [answers, setAnswers] = useState<string[]>([])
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
  const recorderRef = useRef<Recorder | null>(null)
  const sessionIdRef = useRef(`gym-${Math.random().toString(36).slice(2, 10)}`)

  const situation: GymSituation | undefined = gym.situations[situationIndex]
  const assessment = situation?.assessment ?? null
  const timerSeconds = assessment?.time_limit_seconds ?? 180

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

  function endRound() {
    setMicOn(false)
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
      const result = await api.submitAttempt(attempt.attempt_id, {
        answers: answers.map((text, i) => ({
          assessment_item_id: assessment.items[i]?.id ?? `answer-${i}`,
          response_type: 'text',
          text_response: text,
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

  async function send() {
    const text = input.trim()
    if (!text || finished) return
    setInput('')
    setMicOn(false)
    setAnswers((prev) => [...prev, text])
    // Ask the Teacher agent (stage=gym) for the NPC's next line.
    try {
      await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: text,
        language: getStoredLanguage(),
        stage: 'gym',
        gym_id: gym.id,
        situation_id: situation?.id,
      })
    } catch {
      /* backend offline — the answer is still recorded locally */
    }
  }

  async function toggleVoice() {
    if (finished) return
    if (micOn) {
      setMicOn(false)
      const rec = recorderRef.current
      recorderRef.current = null
      if (!rec) return
      try {
        const blob = await rec.stop()
        const result = await api.transcribe(blob, getStoredLanguage())
        if (result.transcript) setInput(result.transcript)
      } catch {
        /* voice failed — text input still works */
      }
      return
    }
    try {
      recorderRef.current = await startRecording()
      setMicOn(true)
    } catch {
      /* mic unavailable */
    }
  }

  function replay() {
    setAnswers([])
    setInput('')
    setMicOn(false)
    setBackendScore(null)
    setFinished(false)
    setShowScorecard(false)
    setSecondsLeft(timerSeconds)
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
              {/* Situation details */}
              <Panel className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <SectionLabel>Challenge</SectionLabel>
                  <Tag tone="muted">{situation.difficulty}</Tag>
                </div>
                <h2 className="mt-2 font-display text-[13px] leading-relaxed text-foreground uppercase">
                  {situation.title}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{situation.scenario}</p>
                <div className="mt-3 border-l-4 border-primary bg-background px-3 py-2">
                  <p className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Your task</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-foreground">{situation.task}</p>
                </div>
                {assessment && (
                  <div className="mt-3 border-t-2 border-dashed border-border pt-3">
                    <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                      Assessment · {assessment.title}
                    </p>
                    {assessment.instructions && (
                      <p className="mt-1 text-[12px] leading-relaxed text-muted">{assessment.instructions}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Tag tone="muted">Pass {Math.round(assessment.pass_score * 100)}%</Tag>
                      <Tag tone="muted">Max hints {assessment.max_hints}</Tag>
                      {assessment.time_limit_seconds && (
                        <Tag tone="muted">{assessment.time_limit_seconds}s</Tag>
                      )}
                    </div>
                  </div>
                )}
                {situation.playground && (
                  <p className="mt-3 font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                    Playground · {situation.playground.playground_type}
                  </p>
                )}
              </Panel>

              {/* Answer area */}
              {!finished ? (
                <Panel className="p-4">
                  <div className="flex items-center gap-2.5">
                    <SageFace size="sm" />
                    <div>
                      <SectionLabel>Sage</SectionLabel>
                      <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                        {situation.task}
                      </p>
                    </div>
                  </div>

                  {answers.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-2">
                      {answers.map((a, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 border-2 border-accent/60 bg-background px-2.5 py-2"
                        >
                          <span className="font-display text-[8px] tracking-[0.14em] text-accent uppercase">
                            {profile.name}
                          </span>
                          <p className="min-w-0 text-[13px] leading-relaxed text-foreground">{a}</p>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void send()
                    }}
                    className="mt-3 flex items-center gap-1.5 border-2 border-border-strong bg-background p-1.5"
                  >
                    <label htmlFor="gym-situation-reply" className="sr-only">
                      Your answer
                    </label>
                    <input
                      id="gym-situation-reply"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={micOn ? 'Listening…' : 'Type or speak your answer…'}
                      className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void toggleVoice()}
                      aria-label={micOn ? 'Stop voice input' : 'Speak your answer'}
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
                      disabled={!input.trim()}
                      aria-label="Send your answer"
                      className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground disabled:pointer-events-none disabled:opacity-40"
                    >
                      <SendHorizontal className="size-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <PixelButton size="sm" onClick={endRound} disabled={answers.length === 0}>
                      <Check className="size-3.5" aria-hidden="true" />
                      Finish situation
                    </PixelButton>
                    <PixelButton variant="ghost" size="sm" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Reset
                    </PixelButton>
                  </div>
                </Panel>
              ) : (
                <Panel className="p-4">
                  <div className="flex items-center gap-2.5">
                    <SageFace size="sm" />
                    <div>
                      <SectionLabel>Sage</SectionLabel>
                      <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                        {submitting ? 'Checking your answer…' : 'Here is what I heard.'}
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
