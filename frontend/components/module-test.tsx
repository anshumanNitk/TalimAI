'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Clock, Mic, RotateCcw, X } from 'lucide-react'
import { MODULE_TEST_XP, TEST_SECONDS } from '@/lib/academy-data'
import { Panel, PixelButton, SectionLabel, Tag } from '@/components/kit'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { startLiveVoice, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

const WAVE_BARS = [6, 14, 9, 18, 11, 22, 8, 16, 12, 20, 7, 13, 17, 9, 15, 10, 19, 8, 14, 11]

function formatTime(totalSeconds: number) {
  const m = Math.floor(Math.max(0, totalSeconds) / 60)
  const s = Math.max(0, totalSeconds) % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** A question as returned by the backend module-test generator. */
export interface GeneratedQuestion {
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
}

/** Normalise a romanized answer so diacritics and spacing don't matter. */
function normalizeRoman(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function isCorrect(q: GeneratedQuestion, answer: string | undefined): boolean {
  if (answer === undefined || answer.trim() === '') return false
  const norm = answer.trim().toLowerCase()
  switch (q.kind) {
    case 'choice':
      return Number(answer) === (q.answer_index ?? -1)
    case 'numeric': {
      const n = Number(answer.trim())
      if (Number.isNaN(n) || q.expected_value === null || q.expected_value === undefined) return false
      return Math.abs(n - q.expected_value) <= (q.tolerance ?? 0.01)
    }
    case 'type': {
      // Accept native-script answers, romanized variants, and a loose
      // romanization match so a beginner can answer in either script.
      const nativeMatch = (q.answers ?? []).some((a) => a.trim().toLowerCase() === norm)
      if (nativeMatch) return true
      const romanNorm = normalizeRoman(answer)
      if (!romanNorm) return false
      const romanCandidates = [...(q.answer_romans ?? []), ...(q.answers ?? [])]
      return romanCandidates.some((a) => normalizeRoman(a) === romanNorm)
    }
    case 'code':
    case 'speech':
      return norm.length > 0
  }
}

function correctAnswerLabel(q: GeneratedQuestion): string {
  switch (q.kind) {
    case 'choice': {
      const idx = q.answer_index ?? -1
      const label = q.options?.[idx] ?? '—'
      const roman = q.option_romans?.[idx]
      return roman ? `${label} · ${roman}` : label
    }
    case 'numeric':
      return q.expected_value !== null && q.expected_value !== undefined
        ? String(q.expected_value)
        : '—'
    case 'type': {
      const native = q.answers?.[0] ?? '—'
      const roman = q.answer_romans?.[0]
      return roman ? `${native} · ${roman}` : native
    }
    case 'code':
      return q.sample_answer ?? 'Any working solution'
    case 'speech':
      return q.sample_answer ?? 'Any clear spoken answer'
  }
}

interface ModuleTestProps {
  onExit: () => void
  onComplete: () => void | Promise<void>
  onReviewLesson: () => void
  moduleId?: string | null
  moduleName?: string | null
}

export function ModuleTest({ onExit, onComplete, onReviewLesson, moduleId, moduleName }: ModuleTestProps) {
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [secondsLeft, setSecondsLeft] = useState(TEST_SECONDS)
  const [submitted, setSubmitted] = useState(false)
  const [completionBusy, setCompletionBusy] = useState(false)
  const [completionError, setCompletionError] = useState<string | null>(null)
  const completionPromiseRef = useRef<Promise<void> | null>(null)
  const completionSavedRef = useRef(false)
  const [recording, setRecording] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const recorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const [backendScore, setBackendScore] = useState<{
    percentage: number
    verdict: string
    remarks?: string
  } | null>(null)

  // Generate the test for this module (domain-aware, never hardcoded).
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    void (async () => {
      try {
        const res = await api.generateModuleTest({
          module_id: moduleId ?? null,
          module_name: moduleName ?? null,
          language: getStoredLanguage(),
        })
        if (cancelled) return
        if (!res.questions?.length) {
          setLoadError('Sage could not build a test for this module yet.')
          return
        }
        setQuestions(res.questions)
        setIndex(0)
        setAnswers({})
        setSecondsLeft(TEST_SECONDS)
        setSubmitted(false)
      } catch {
        if (!cancelled) setLoadError('Could not reach Sage to build the test.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [moduleId, moduleName])

  // The timer is armed by the system the moment the test mounts — the learner cannot start or stop it.
  useEffect(() => {
    if (submitted || loading || questions.length === 0) return
    if (secondsLeft <= 0) {
      finishTest()
      return
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, submitted, loading, questions.length])

  useEffect(() => {
    return () => {
      voiceAbortRef.current?.abort()
      recorderRef.current?.cancel()
    }
  }, [])

  const question = questions[index]
  const answer = question ? answers[index] : undefined
  const answered = typeof answer === 'string' && answer.trim().length > 0
  const isLastQuestion = index === questions.length - 1
  const correctCount = questions.filter((q, i) => isCorrect(q, answers[i])).length
  const passed = questions.length > 0 && correctCount >= Math.ceil(questions.length * 0.6)
  const pct = questions.length ? Math.round((correctCount / questions.length) * 100) : 0
  const timeLow = secondsLeft <= 15 && !submitted

  function resetTest() {
    setIndex(0)
    setAnswers({})
    setSecondsLeft(TEST_SECONDS)
    setSubmitted(false)
    setBackendScore(null)
    setCompletionError(null)
  }

  function saveCompletion(): Promise<void> {
    if (completionSavedRef.current) return Promise.resolve()
    if (completionPromiseRef.current) return completionPromiseRef.current
    setCompletionBusy(true)
    setCompletionError(null)
    const pending = Promise.resolve()
      .then(() => onComplete())
      .then(() => { completionSavedRef.current = true })
      .catch((error: unknown) => {
        setCompletionError('Could not save your completion. Please try again.')
        throw error
      })
      .finally(() => {
        completionPromiseRef.current = null
        setCompletionBusy(false)
      })
    completionPromiseRef.current = pending
    return pending
  }

  async function continueToCurriculum() {
    try {
      await saveCompletion()
      onExit()
    } catch {
      // Leave the score screen open so the learner can retry saving.
    }
  }

  /** Best-effort: submit the academy test to the backend for evaluation. */
  function submitToBackend() {
    void (async () => {
      try {
        const attempt = await api.createAttempt({
          assessment_id: `academy-${moduleId ?? 'module'}`,
          stage: 'academy',
        })
        await api.submitAttempt(attempt.attempt_id, {
          answers: questions.map((q, i) => ({
            assessment_item_id: `q${i + 1}`,
            response_type:
              q.kind === 'choice'
                ? 'multiple_choice'
                : q.kind === 'numeric'
                  ? 'numeric'
                  : q.kind === 'code'
                    ? 'code'
                    : q.kind === 'speech'
                      ? 'speech'
                      : 'text',
            text_response: answers[i] ?? '',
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
    voiceAbortRef.current?.abort()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setSubmitted(true)
    submitToBackend()
    if (passed) void saveCompletion().catch(() => {})
  }

  async function toggleSpeech() {
    if (voiceBusy) return
    if (recording) {
      recorderRef.current?.stop()
      return
    }
    setVoiceBusy(true)
    setVoiceError(null)
    const controller = new AbortController()
    voiceAbortRef.current = controller
    try {
      const update = (text: string) => setAnswers((a) => ({ ...a, [index]: text }))
      recorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: getStoredLanguage(),
        onCapturing: () => setRecording(true),
        onPartial: update,
        onProcessing: () => { setRecording(false); setVoiceBusy(true) },
        onFinal: (text) => { if (text.trim()) update(text); recorderRef.current = null; setRecording(false); setVoiceBusy(false); if (!text.trim()) setVoiceError('I could not hear that. Please try again.') },
        onError: (message) => { recorderRef.current = null; setRecording(false); setVoiceBusy(false); setVoiceError(message) },
      })
      setRecording(true)
    } catch {
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background bg-dither px-4">
        <p className="font-display text-[11px] tracking-[0.14em] text-foreground uppercase">
          Sage is building your module test…
        </p>
        <div className="flex gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-2 animate-blink bg-primary"
              style={{ animationDelay: `${i * 160}ms` }}
            />
          ))}
        </div>
        <PixelButton variant="ghost" size="sm" onClick={onExit}>
          <X className="size-3.5" aria-hidden="true" />
          Exit
        </PixelButton>
      </div>
    )
  }

  if (loadError || questions.length === 0) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background bg-dither px-4">
        <Panel className="w-full max-w-md p-6 text-center">
          <p className="text-[13px] leading-relaxed text-muted">
            {loadError ?? 'No test questions available.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <PixelButton size="sm" onClick={onReviewLesson}>
              Review the lesson
            </PixelButton>
            <PixelButton variant="ghost" size="sm" onClick={onExit}>
              Exit
            </PixelButton>
          </div>
        </Panel>
      </div>
    )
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
            {moduleName ?? 'Module'} <span className="text-muted">· Test</span>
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
                  ? 'You cleared this module. Sage added it to your path.'
                  : `You need ${Math.ceil(questions.length * 0.6)} of ${questions.length} to clear the module. Review the board and try once more.`}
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
                const ok = isCorrect(q, answers[i])
                return (
                  <li key={i} className="flex items-start gap-3 border-2 border-border bg-background p-3">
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
                  <PixelButton size="lg" onClick={() => void continueToCurriculum()} disabled={completionBusy}>
                    {completionBusy ? 'Saving progress…' : 'Continue to curriculum'}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </PixelButton>
                  <PixelButton variant="ghost" size="lg" onClick={resetTest} disabled={completionBusy}>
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
            {completionError && <p role="alert" className="mt-3 text-center text-sm text-destructive">{completionError}</p>}
          </Panel>
        ) : (
          <Panel className="animate-rise w-full max-w-2xl p-5 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <SectionLabel>
                Question {index + 1} / {questions.length}
              </SectionLabel>
              <span className="flex gap-1" aria-hidden="true">
                {questions.map((_, i) => (
                  <span
                    key={i}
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

            <div className="mt-5">
              {question.kind === 'choice' && (
                <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Answer options">
                  {(question.options ?? []).map((option, i) => {
                    const selected = answer === String(i)
                    return (
                      <button
                        key={i}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setAnswers((a) => ({ ...a, [index]: String(i) }))}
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
                          <span className="block text-[15px] leading-snug text-foreground md:text-base">{option}</span>
                          {question.option_romans?.[i] && (
                            <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                              {question.option_romans[i]}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {question.kind === 'type' && (
                <div className="border-2 border-border bg-background p-4 md:p-5">
                  <label htmlFor="type-answer" className="sr-only">
                    Your answer
                  </label>
                  <input
                    id="type-answer"
                    value={answer ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                    placeholder={question.placeholder ?? 'Type your answer…'}
                    autoComplete="off"
                    className="h-12 w-full border-2 border-primary bg-surface px-3 text-[15px] text-chalk placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                  <p className="mt-2 text-[12px] leading-relaxed text-muted">
                    You can answer in native script or romanized letters.
                  </p>
                </div>
              )}

              {question.kind === 'numeric' && (
                <div className="border-2 border-border bg-background p-4 md:p-5">
                  <label htmlFor="numeric-answer" className="sr-only">
                    Your numeric answer
                  </label>
                  <input
                    id="numeric-answer"
                    value={answer ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                    placeholder={question.placeholder ?? 'Enter a number…'}
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-12 w-48 border-2 border-primary bg-surface px-3 text-center font-mono text-xl text-chalk placeholder:text-sm placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              )}

              {question.kind === 'code' && (
                <div className="border-2 border-border bg-background p-4 md:p-5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                      {question.language ?? 'code'}
                    </span>
                  </div>
                  <label htmlFor="code-answer" className="sr-only">
                    Your code
                  </label>
                  <textarea
                    id="code-answer"
                    value={answer ?? question.starter_code ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                    rows={8}
                    spellCheck={false}
                    className="w-full resize-y border-2 border-border-strong bg-screen p-3 font-mono text-[13px] leading-relaxed text-chalk focus:border-primary focus:outline-none"
                  />
                </div>
              )}

              {question.kind === 'speech' && (
                <div className="border-2 border-border bg-background p-4 md:p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <PixelButton
                      variant={recording ? 'accent' : 'primary'}
                      size="sm"
                      onClick={() => void toggleSpeech()}
                      disabled={voiceBusy}
                    >
                      <Mic className="size-3.5" aria-hidden="true" />
                      {recording ? 'Listening…' : voiceBusy ? 'Connecting or processing…' : 'Speak your answer'}
                    </PixelButton>
                    <span className="flex h-6 items-center gap-[3px]" aria-hidden="true">
                      {WAVE_BARS.map((h, i) => (
                        <span
                          key={i}
                          className={cn(
                            'w-[3px] origin-center',
                            recording ? 'animate-eq bg-accent' : 'bg-border-strong',
                          )}
                          style={
                            recording
                              ? { height: `${h}px`, animationDelay: `${i * 55}ms` }
                              : { height: `${Math.max(4, h / 2)}px` }
                          }
                        />
                      ))}
                    </span>
                  </div>
                  {voiceError && <p role="alert" className="mt-2 text-xs text-destructive">{voiceError}</p>}
                  <label htmlFor="speech-answer" className="sr-only">
                    Your spoken answer (transcript)
                  </label>
                  <textarea
                    id="speech-answer"
                    value={answer ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [index]: e.target.value }))}
                    rows={3}
                    placeholder="Speak, or type what you would say…"
                    className="mt-3 w-full resize-none border-2 border-border-strong bg-screen p-3 text-[14px] leading-relaxed text-chalk placeholder:text-muted focus:border-primary focus:outline-none"
                  />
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
                <PixelButton size="lg" disabled={!answered || recording || voiceBusy} onClick={() => setIndex((i) => i + 1)}>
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
