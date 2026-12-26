'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Clock, Play, RotateCcw, X } from 'lucide-react'
import {
  MODULE_TEST_XP,
  ORDERING_FOOD_TEST,
  TEST_SECONDS,
  type TestQuestion,
} from '@/lib/academy-data'
import { Panel, PixelButton, SectionLabel, Tag } from '@/components/kit'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const WAVE_BARS = [6, 14, 9, 18, 11, 22, 8, 16, 12, 20, 7, 13, 17, 9, 15, 10, 19, 8, 14, 11]

const hasKannada = (text: string) => /[\u0C80-\u0CFF]/.test(text)

function formatTime(totalSeconds: number) {
  const m = Math.floor(Math.max(0, totalSeconds) / 60)
  const s = Math.max(0, totalSeconds) % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function isCorrect(question: TestQuestion, answer: string | undefined) {
  if (!answer) return false
  if (question.kind === 'choice') return Number(answer) === question.answer
  const normalized = answer.trim().toLowerCase().replace(/ī/g, 'i')
  return question.answers.some((a) => a.toLowerCase() === normalized)
}

function correctAnswerLabel(question: TestQuestion) {
  if (question.kind === 'choice') {
    const option = question.options[question.answer]
    return option.roman ? `${option.label} · ${option.roman}` : option.label
  }
  return question.answers[0]
}

function OptionLabel({ label, className }: { label: string; className?: string }) {
  return hasKannada(label) ? (
    <span className={cn('font-kannada text-xl leading-snug md:text-2xl', className)}>{label}</span>
  ) : (
    <span className={cn('text-[15px] leading-snug md:text-base', className)}>{label}</span>
  )
}

interface ModuleTestProps {
  onExit: () => void
  onComplete: () => void
  onReviewLesson: () => void
}

export function ModuleTest({ onExit, onComplete, onReviewLesson }: ModuleTestProps) {
  const questions = ORDERING_FOOD_TEST
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [secondsLeft, setSecondsLeft] = useState(TEST_SECONDS)
  const [submitted, setSubmitted] = useState(false)
  const [playingAudio, setPlayingAudio] = useState<string | null>(null)
  const [heard, setHeard] = useState<Record<string, boolean>>({})
  const [backendScore, setBackendScore] = useState<{
    percentage: number
    verdict: string
    remarks?: string
  } | null>(null)
  const audioTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The timer is armed by the system the moment the test mounts — the learner cannot start or stop it.
  useEffect(() => {
    if (submitted) return
    if (secondsLeft <= 0) {
      finishTest()
      return
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [secondsLeft, submitted])

  useEffect(() => {
    return () => {
      if (audioTimer.current) clearTimeout(audioTimer.current)
    }
  }, [])

  const question = questions[index]
  const answer = answers[question.id]
  const answered = typeof answer === 'string' && answer.trim().length > 0
  const isLastQuestion = index === questions.length - 1
  const correctCount = questions.filter((q) => isCorrect(q, answers[q.id])).length
  const passed = correctCount >= 2
  const pct = Math.round((correctCount / questions.length) * 100)
  const timeLow = secondsLeft <= 15 && !submitted

  function resetTest() {
    setIndex(0)
    setAnswers({})
    setSecondsLeft(TEST_SECONDS)
    setSubmitted(false)
    setPlayingAudio(null)
    setHeard({})
  }

  /** Best-effort: submit the academy test to the backend for evaluation. */
  function submitToBackend() {
    void (async () => {
      try {
        const attempt = await api.createAttempt({ assessment_id: 'academy-module-04', stage: 'academy' })
        await api.submitAttempt(attempt.attempt_id, {
          answers: questions.map((q) => ({
            assessment_item_id: q.id,
            response_type: q.kind === 'choice' ? 'multiple_choice' : 'text',
            text_response: answers[q.id] ?? '',
          })),
        })
        const sc = await api.getScorecard(attempt.attempt_id)
        const card = sc.scorecard as
          | { percentage?: number; verdict?: string; remarks?: string }
          | null
        if (card && typeof card.percentage === 'number') {
          setBackendScore({
            percentage: card.percentage,
            verdict: card.verdict ?? 'partial',
            remarks: card.remarks,
          })
        }
      } catch {
        /* backend may be offline; the local result still shows */
      }
    })()
  }

  function finishTest() {
    setSubmitted(true)
    submitToBackend()
  }

  function playAudio(q: Extract<TestQuestion, { kind: 'choice' }>) {
    if (!q.audio) return
    if (playingAudio) {
      if (audioTimer.current) clearTimeout(audioTimer.current)
      setPlayingAudio(null)
      return
    }
    setPlayingAudio(q.id)
    audioTimer.current = setTimeout(() => {
      setPlayingAudio(null)
      setHeard((h) => ({ ...h, [q.id]: true }))
    }, 2100)
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background bg-dither">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-surface px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Exit test">
            <X className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </PixelButton>
          <span className="truncate font-display text-[10px] tracking-[0.1em] text-foreground uppercase">
            Module 04 <span className="text-muted">· Test</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden font-display text-[9px] tracking-[0.12em] text-muted uppercase sm:inline">
            System timer · starts itself
          </span>
          <div
            role="timer"
            aria-label={`Time left: ${formatTime(secondsLeft)}`}
            className={cn(
              'flex items-center gap-2 border-2 bg-background px-2.5 py-2',
              timeLow ? 'border-destructive text-destructive' : 'border-border-strong text-foreground',
            )}
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span className="font-display text-[15px] tracking-wider tabular-nums">{formatTime(secondsLeft)}</span>
            {timeLow && <span className="size-1.5 animate-blink bg-destructive" aria-hidden="true" />}
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 md:px-8">
        {submitted ? (
          <Panel className="animate-rise w-full max-w-xl p-5 md:p-8">
            <div className="text-center">
              <Tag tone={passed ? 'accent' : 'danger'}>{passed ? 'Module cleared' : secondsLeft <= 0 ? "Time's up" : 'Almost there'}</Tag>
              <div className="mt-5 flex items-end justify-center gap-2">
                <span className="font-display text-5xl leading-none text-foreground md:text-6xl">{pct}%</span>
                <span className="mb-1 font-display text-sm text-muted">
                  {correctCount}/{questions.length}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {passed
                  ? 'Ordering food is locked in. Sage added the module to your path.'
                  : 'You need 2 of 3 to clear the module. Review the board and try once more.'}
              </p>
              {backendScore && (
                <div className="mt-4 border-2 border-dashed border-border bg-background p-3 text-left">
                  <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                    Sage&apos;s evaluation
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-foreground">
                    Score {Math.round(backendScore.percentage)}% ·{' '}
                    <span className="text-accent uppercase">{backendScore.verdict}</span>
                  </p>
                  {backendScore.remarks && (
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{backendScore.remarks}</p>
                  )}
                </div>
              )}
            </div>

            <ul className="mt-6 flex flex-col gap-2">
              {questions.map((q, i) => {
                const ok = isCorrect(q, answers[q.id])
                return (
                  <li key={q.id} className="flex items-start gap-3 border-2 border-border bg-background p-3">
                    <span
                      className={cn(
                        'mt-0.5 flex size-5 shrink-0 items-center justify-center border-2',
                        ok
                          ? 'border-accent bg-accent text-accent-foreground'
                          : 'border-destructive bg-destructive text-primary-foreground',
                      )}
                      aria-hidden="true"
                    >
                      {ok ? <Check className="size-3" /> : <X className="size-3" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] leading-relaxed text-foreground">
                        Q{i + 1}. {q.prompt}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        Answer: <span className="text-chalk">{correctAnswerLabel(q)}</span>
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>

            {passed && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2 border-t-2 border-dashed border-border pt-5">
                <Tag tone="primary">+{MODULE_TEST_XP} XP</Tag>
                <Tag tone="muted">Time used {formatTime(TEST_SECONDS - secondsLeft)}</Tag>
                <Tag tone="muted">Accuracy {pct}%</Tag>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              {passed ? (
                <>
                  <PixelButton size="lg" onClick={onComplete}>
                    Continue to curriculum
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </PixelButton>
                  <PixelButton variant="ghost" size="lg" onClick={resetTest}>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Retry test
                  </PixelButton>
                </>
              ) : (
                <>
                  <PixelButton size="lg" onClick={resetTest}>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Retry test
                  </PixelButton>
                  <PixelButton variant="ghost" size="lg" onClick={onReviewLesson}>
                    Review the lesson
                  </PixelButton>
                </>
              )}
            </div>
          </Panel>
        ) : (
          <Panel className="animate-rise w-full max-w-2xl p-5 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <SectionLabel>
                Question {index + 1} / {questions.length}
              </SectionLabel>
              <span className="flex gap-1" aria-hidden="true">
                {questions.map((q, i) => (
                  <span
                    key={q.id}
                    className={cn(
                      'h-2 w-6 border',
                      i < index && 'border-accent bg-accent',
                      i === index && 'border-primary bg-primary',
                      i > index && 'border-border-strong bg-surface-2',
                    )}
                  />
                ))}
              </span>
            </div>

            <h1 className="mt-5 text-balance font-display text-lg leading-relaxed text-foreground md:text-xl">
              {question.prompt}
            </h1>
            {question.helper && <p className="mt-2 text-sm leading-relaxed text-muted">{question.helper}</p>}

            {question.kind === 'choice' && question.audio && (
              <div className="mt-5 flex flex-wrap items-center gap-3 border-2 border-border bg-background p-3">
                <PixelButton
                  variant={playingAudio === question.id ? 'accent' : 'primary'}
                  size="sm"
                  onClick={() => playAudio(question)}
                  aria-label={playingAudio === question.id ? 'Stop audio' : 'Play Kannada audio'}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  {playingAudio === question.id ? 'Playing…' : 'Play audio'}
                </PixelButton>
                <span className="flex h-6 items-center gap-[3px]" aria-hidden="true">
                  {WAVE_BARS.map((h, i) => (
                    <span
                      key={i}
                      className={cn(
                        'w-[3px] origin-center',
                        playingAudio === question.id ? 'animate-eq bg-accent' : 'bg-border-strong',
                      )}
                      style={
                        playingAudio === question.id
                          ? { height: `${h}px`, animationDelay: `${i * 55}ms` }
                          : { height: `${Math.max(4, h / 2)}px` }
                      }
                    />
                  ))}
                </span>
                {heard[question.id] && (
                  <span className="flex w-full flex-wrap items-baseline gap-x-3">
                    <span className="font-kannada text-xl text-accent">{question.audio.kn}</span>
                    <span className="text-sm text-muted">{question.audio.roman}</span>
                  </span>
                )}
                {playingAudio !== question.id && !heard[question.id] && (
                  <span className="text-xs text-muted">Listen once — then pick your answer.</span>
                )}
              </div>
            )}

            <div className="mt-5">
              {question.kind === 'choice' ? (
                <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Answer options">
                  {question.options.map((option, i) => {
                    const selected = answer === String(i)
                    return (
                      <button
                        key={option.label}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setAnswers((a) => ({ ...a, [question.id]: String(i) }))}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 border-2 p-3 text-left transition-colors md:p-3.5',
                          selected
                            ? 'border-primary bg-surface-2 pixel-shadow-sm'
                            : 'border-border bg-background hover:border-border-strong',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-7 shrink-0 items-center justify-center border-2 font-display text-[10px]',
                            selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong text-muted',
                          )}
                          aria-hidden="true"
                        >
                          {selected ? <Check className="size-3.5" /> : String.fromCharCode(65 + i)}
                        </span>
                        <span className="min-w-0">
                          <OptionLabel label={option.label} className={selected ? 'text-foreground' : 'text-foreground'} />
                          {option.roman && <span className="mt-1 block text-[13px] text-muted">{option.roman}</span>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="border-2 border-border bg-background p-4 md:p-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
                    <span className="font-kannada text-2xl leading-none text-accent md:text-3xl">{question.blankBefore}</span>
                    <label htmlFor="blank-answer" className="sr-only">
                      Fill in the missing word
                    </label>
                    <input
                      id="blank-answer"
                      value={answer ?? ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [question.id]: e.target.value }))}
                      placeholder={question.placeholder}
                      autoComplete="off"
                      className="h-12 w-44 border-2 border-primary bg-surface px-3 text-center font-kannada text-2xl text-chalk placeholder:font-mono placeholder:text-xs placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-52"
                    />
                    <span className="font-kannada text-2xl leading-none text-accent md:text-3xl">{question.blankAfter}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-7 flex items-center justify-between gap-3">
              <span className="hidden text-xs text-muted sm:inline">The timer submits the test when it hits 00:00.</span>
              {isLastQuestion ? (
                <PixelButton size="lg" disabled={!answered} onClick={finishTest}>
                  Submit test
                  <Check className="size-3.5" aria-hidden="true" />
                </PixelButton>
              ) : (
                <PixelButton size="lg" disabled={!answered} onClick={() => setIndex((i) => i + 1)}>
                  Next question
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </PixelButton>
              )}
            </div>
          </Panel>
        )}
      </main>
    </div>
  )
}
