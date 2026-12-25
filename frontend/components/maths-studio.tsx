'use client'

import { useMemo, useRef, useState } from 'react'
import { Check, Crosshair, Eye, RotateCcw, Save, X } from 'lucide-react'
import { EQUATION_TASK, MATHS_XP } from '@/lib/studio-data'
import type { Profile } from '@/lib/academy-data'
import { Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { StudioHeader } from '@/components/studio-header'
import { compileExpression, formatNumber, formatQuadratic, QuadraticPlot } from '@/components/quadratic-plot'
import { cn } from '@/lib/utils'

type MathTab = 'graphs' | 'equations' | 'log'
type Tone = 'ok' | 'bad' | 'muted'
type Mark = 'ok' | 'first' | 'bad'
type Coefficient = 'a' | 'b' | 'c'

interface LogEntry {
  id: number
  activity: 'Graphs' | 'Equations'
  prompt: string
  answer: string
  correct?: boolean
}

const TABS: { id: MathTab; label: string }[] = [
  { id: 'graphs', label: 'Graphs' },
  { id: 'equations', label: 'Equations' },
  { id: 'log', label: 'My answers' },
]

const TAB_HEADING: Record<MathTab, string> = {
  graphs: 'Live plot',
  equations: 'Guided solution',
  log: 'Saved answers',
}

const TAB_HINT: Record<MathTab, { kicker: string; text: string }> = {
  graphs: {
    kicker: 'Graphs · live',
    text: 'The number in front of x² sets how fast the parabola opens. Set a to −1 and watch it flip upside down.',
  },
  equations: {
    kicker: 'Equations · steps',
    text: 'Look at +y and −y. Adding the two equations removes y in one move — after that it is just 3x = 5.',
  },
  log: {
    kicker: 'Answers · log',
    text: 'Every guess and explanation you save lands here. Read your own notes back before a test.',
  },
}

const COEFFICIENTS: { key: Coefficient; hint: string; min: number; max: number }[] = [
  { key: 'a', hint: 'curve width', min: -3, max: 3 },
  { key: 'b', hint: 'slide', min: -10, max: 10 },
  { key: 'c', hint: 'y-intercept', min: -10, max: 10 },
]

function toneClass(tone: Tone | undefined): string {
  if (tone === 'ok') return 'text-accent'
  if (tone === 'bad') return 'text-destructive'
  return 'text-muted'
}

function parseValue(raw: string): number | null {
  const value = raw.trim().replace(/−/g, '-')
  const fraction = value.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/)
  if (fraction) {
    const denominator = Number(fraction[2])
    return denominator === 0 ? null : Number(fraction[1]) / denominator
  }
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : null
}

interface MathsStudioProps {
  profile: Profile
  xp: number
  onChangeTrack: () => void
  onEarnXp: (amount: number, note: string) => void
  onStartLesson?: () => void
  onOpenGymWorld?: () => void
  embedded?: boolean
}

export function MathsStudio({
  profile,
  xp,
  onChangeTrack,
  onEarnXp,
  onStartLesson,
  onOpenGymWorld,
  embedded = false,
}: MathsStudioProps) {
  const [tab, setTab] = useState<MathTab>('graphs')
  const [coeffs, setCoeffs] = useState<Record<Coefficient, number>>({ a: 1, b: 0, c: -4 })
  const [extraSrc, setExtraSrc] = useState('')
  const [picking, setPicking] = useState(false)
  const [guess, setGuess] = useState<[number, number] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [explain, setExplain] = useState('')
  const [graphNote, setGraphNote] = useState<{ tone: Tone; text: string } | null>(null)
  const [answers, setAnswers] = useState<string[]>(() => EQUATION_TASK.steps.map(() => ''))
  const [marks, setMarks] = useState<Mark[] | null>(null)
  const [equationNote, setEquationNote] = useState<{ tone: Tone; text: string } | null>(null)
  const [mastered, setMastered] = useState(false)
  const [log, setLog] = useState<LogEntry[]>([])
  const nextLogId = useRef(1)

  const { a, b, c } = coeffs
  const extra = useMemo(() => (extraSrc.trim() ? compileExpression(extraSrc) : null), [extraSrc])
  const extraInvalid = extraSrc.trim().length > 0 && extra === null
  const equationText = formatQuadratic(a, b, c)
  const savedLog = [...log].reverse()
  const scored = log.filter((entry) => entry.correct !== undefined)
  const correctCount = scored.filter((entry) => entry.correct).length

  function record(entry: Omit<LogEntry, 'id'>) {
    const id = nextLogId.current
    nextLogId.current += 1
    setLog((prev) => [...prev, { ...entry, id }])
  }

  function setCoefficient(key: Coefficient, value: number) {
    setCoeffs((prev) => ({ ...prev, [key]: value }))
    if (revealed) {
      setRevealed(false)
      setGuess(null)
      setGraphNote(null)
    }
  }

  function resetGraph() {
    setCoeffs({ a: 1, b: 0, c: -4 })
    setExtraSrc('')
    setPicking(false)
    setGuess(null)
    setRevealed(false)
    setGraphNote(null)
  }

  function startPredict() {
    const direction = Math.random() < 0.5 ? -1 : 1
    const h = Math.floor(Math.random() * 5) - 2
    const k = Math.floor(Math.random() * 7) - 3
    setCoeffs({ a: direction, b: -2 * direction * h, c: direction * h * h + k })
    setPicking(true)
    setRevealed(false)
    setGuess(null)
    setGraphNote({ tone: 'muted', text: 'Read the equation, then tap the graph where you think the turning point is.' })
  }

  function handlePick(x: number, y: number) {
    setGuess([x, y])
    setGraphNote({ tone: 'muted', text: 'Guess placed. Press Reveal to check it against the turning point.' })
  }

  function reveal() {
    if (!guess) {
      setGraphNote({ tone: 'muted', text: 'Tap the graph first to make your prediction.' })
      return
    }
    const h = -b / (2 * a)
    const k = c - (b * b) / (4 * a)
    const right = Math.hypot(guess[0] - h, guess[1] - k) <= 0.8
    setPicking(false)
    setRevealed(true)
    record({
      activity: 'Graphs',
      prompt: `Turning point of ${equationText}`,
      answer: `(${formatNumber(guess[0])}, ${formatNumber(guess[1])})`,
      correct: right,
    })
    if (right) {
      setGraphNote({ tone: 'ok', text: 'Excellent prediction! That square is the turning point.' })
      onEarnXp(MATHS_XP.predict, 'Turning point predicted')
    } else {
      setGraphNote({
        tone: 'bad',
        text: `The turning point is (${formatNumber(h)}, ${formatNumber(k)}). Compare it with your mark on the graph.`,
      })
    }
  }

  function saveExplanation() {
    if (!explain.trim()) {
      setGraphNote({ tone: 'muted', text: 'Write a sentence or two first.' })
      return
    }
    record({ activity: 'Graphs', prompt: `Explanation for ${equationText}`, answer: explain.trim() })
    setExplain('')
    setGraphNote({ tone: 'ok', text: 'Saved. Explaining it yourself helps it stick.' })
  }

  function setAnswer(index: number, value: string) {
    setAnswers((prev) => prev.map((item, i) => (i === index ? value : item)))
  }

  function clearEquations() {
    setAnswers(EQUATION_TASK.steps.map(() => ''))
    setMarks(null)
    setEquationNote(null)
  }

  function checkEquation() {
    const result = EQUATION_TASK.steps.map((step, i) => {
      const value = answers[i].trim()
      if (step.options) return value === step.expected
      if (!value || value.includes('x')) return false
      const given = parseValue(value)
      const expected = parseValue(step.expected)
      return given !== null && expected !== null && Math.abs(given - expected) < 1e-9
    })
    const firstWrong = result.indexOf(false)
    setMarks(result.map((ok, i) => (ok ? 'ok' : i === firstWrong ? 'first' : 'bad')))
    record({
      activity: 'Equations',
      prompt: EQUATION_TASK.prompt,
      answer: answers.map((value) => value.trim() || 'blank').join('; '),
      correct: firstWrong < 0,
    })
    if (firstWrong < 0) {
      setEquationNote({ tone: 'ok', text: `All four steps are correct: ${EQUATION_TASK.result}.` })
      if (!mastered) {
        setMastered(true)
        onEarnXp(MATHS_XP.equations, 'Equations solved')
      }
    } else {
      setEquationNote({
        tone: 'bad',
        text: `Step ${firstWrong + 1} is where it first goes wrong. ${EQUATION_TASK.steps[firstWrong].hint}`,
      })
    }
  }

  return (
    <div className="min-h-dvh bg-background bg-dither">
      {!embedded && (
        <StudioHeader
          tag="Maths · Graphs & equations"
          profile={profile}
          xp={xp}
          onChangeTrack={onChangeTrack}
          onStartLesson={onStartLesson}
          onOpenMap={onOpenGymWorld}
        />
      )}

      <main className="mx-auto w-full max-w-6xl px-5 py-8 md:px-8 md:py-10">
        <div className="flex flex-col gap-3">
          <SectionLabel>Maths studio</SectionLabel>
          <h1 className="text-balance font-display text-2xl leading-snug text-foreground md:text-3xl">
            Graphs &amp; equations, live.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Shape a parabola and predict its turning point, solve a pair of equations one move at a time, and keep a log
            of every answer.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Maths activities">
          {TABS.map((item) => (
            <PixelButton
              key={item.id}
              size="sm"
              variant={tab === item.id ? 'primary' : 'ghost'}
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.id === 'log' && log.length > 0 ? `${item.label} · ${log.length}` : item.label}
            </PixelButton>
          ))}
        </div>

        <div className="mt-4 grid items-start gap-4 min-[860px]:grid-cols-[minmax(0,1fr)_minmax(0,250px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,290px)]">
          <Panel className="min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b-2 border-border bg-surface-2 px-4 py-3">
              <Tag tone="primary">Tool · Maths</Tag>
              <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                {TAB_HEADING[tab]}
              </span>
            </div>

            <div className="p-4 md:p-5">
              {tab === 'graphs' && (
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <SectionLabel>Explore a quadratic</SectionLabel>
                      <p className="mt-2 font-display text-lg leading-relaxed text-primary md:text-xl">{equationText}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <PixelButton variant="ghost" size="sm" onClick={resetGraph} disabled={picking}>
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Reset
                      </PixelButton>
                      {picking ? (
                        <PixelButton size="sm" onClick={reveal}>
                          <Eye className="size-3.5" aria-hidden="true" />
                          Reveal
                        </PixelButton>
                      ) : (
                        <PixelButton size="sm" onClick={startPredict}>
                          <Crosshair className="size-3.5" aria-hidden="true" />
                          Predict turning point
                        </PixelButton>
                      )}
                    </div>
                  </div>

                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                    {picking
                      ? 'Sliders are locked. Read the equation and tap the grid where the turning point should be.'
                      : 'Move the sliders to shape the parabola, or move across the graph to inspect coordinates.'}
                  </p>

                  <div className="mt-3">
                    <QuadraticPlot
                      a={a}
                      b={b}
                      c={c}
                      extra={extra}
                      guess={guess}
                      picking={picking}
                      onPick={handlePick}
                    />
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {COEFFICIENTS.map((item) => (
                      <label key={item.key} className="block border-2 border-border bg-background/60 px-3 py-2.5">
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                            {item.key} · {item.hint}
                          </span>
                          <output className="font-display text-[11px] text-chalk">{formatNumber(coeffs[item.key])}</output>
                        </span>
                        <input
                          type="range"
                          min={item.min}
                          max={item.max}
                          step={0.5}
                          value={coeffs[item.key]}
                          disabled={picking}
                          aria-label={`${item.key}, ${item.hint}`}
                          onChange={(event) => setCoefficient(item.key, Number(event.target.value))}
                          className="mt-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="mt-3">
                    <label
                      htmlFor="extra-function"
                      className="font-display text-[9px] tracking-[0.14em] text-muted uppercase"
                    >
                      Also plot
                    </label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        id="extra-function"
                        value={extraSrc}
                        onChange={(event) => setExtraSrc(event.target.value)}
                        placeholder="e.g. x + 2, x^2 - 2x, sqrt(x)"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={extraInvalid}
                        aria-describedby="extra-function-note"
                        className={cn(
                          'h-9 min-w-0 flex-1 border-2 bg-background px-2.5 font-mono text-[14px] text-foreground placeholder:text-muted/60 focus:outline-none',
                          extraInvalid ? 'border-destructive' : 'border-border focus:border-primary',
                        )}
                      />
                      <span
                        id="extra-function-note"
                        className={cn('text-[12px] leading-relaxed', extraInvalid ? 'text-destructive' : 'text-muted')}
                      >
                        {extraInvalid ? (
                          "Sage can't read that function yet."
                        ) : extra ? (
                          <span className="flex items-center gap-1.5">
                            <span className="size-2 bg-accent" aria-hidden="true" />
                            extra function
                          </span>
                        ) : (
                          'optional'
                        )}
                      </span>
                    </div>
                  </div>

                  <p aria-live="polite" className={cn('mt-3 min-h-5 text-[13px] leading-relaxed', toneClass(graphNote?.tone))}>
                    {graphNote?.text ?? ''}
                  </p>

                  <div className="mt-4 border-t-2 border-dashed border-border pt-4">
                    <label
                      htmlFor="graph-explain"
                      className="font-display text-[9px] tracking-[0.14em] text-muted uppercase"
                    >
                      Explain it yourself
                    </label>
                    <textarea
                      id="graph-explain"
                      value={explain}
                      onChange={(event) => setExplain(event.target.value)}
                      rows={2}
                      placeholder="What did changing a, b or c do?"
                      className="mt-2 w-full resize-y border-2 border-border bg-background px-3 py-2 text-[14px] leading-relaxed text-foreground placeholder:text-muted/60 focus:border-primary focus:outline-none"
                    />
                    <div className="mt-2 flex justify-end">
                      <PixelButton variant="ghost" size="sm" onClick={saveExplanation}>
                        <Save className="size-3.5" aria-hidden="true" />
                        Save explanation
                      </PixelButton>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'equations' && (
                <div>
                  <SectionLabel>Solve step by step</SectionLabel>
                  <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">
                    {EQUATION_TASK.title}
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                    One move at a time. Leave answers as a whole number or a fraction like 5/3.
                  </p>

                  <ol className="mt-4 flex flex-col gap-3">
                    {EQUATION_TASK.steps.map((step, i) => {
                      const mark = marks?.[i]
                      const fieldClass =
                        mark === 'ok'
                          ? 'border-accent'
                          : mark === 'first' || mark === 'bad'
                            ? 'border-destructive'
                            : 'border-border-strong focus:border-primary'
                      return (
                        <li key={step.question}>
                          <div className="border-2 border-border bg-background/60 p-3">
                            <div className="flex items-start gap-3">
                              <span className="flex size-8 shrink-0 items-center justify-center border-2 border-border-strong bg-surface-2 font-display text-[11px] text-muted">
                                {i + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <label
                                  htmlFor={`eq-step-${i}`}
                                  className="block text-[14px] leading-relaxed text-foreground"
                                >
                                  {step.question}
                                </label>
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                  {step.options ? (
                                    <select
                                      id={`eq-step-${i}`}
                                      value={answers[i]}
                                      onChange={(event) => setAnswer(i, event.target.value)}
                                      className={cn(
                                        'h-9 cursor-pointer border-2 bg-surface px-2 font-mono text-[14px] text-foreground focus:outline-none',
                                        fieldClass,
                                      )}
                                    >
                                      <option value="">Choose…</option>
                                      {step.options.map((option) => (
                                        <option key={option} value={option}>
                                          {option}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      id={`eq-step-${i}`}
                                      value={answers[i]}
                                      onChange={(event) => setAnswer(i, event.target.value)}
                                      onKeyDown={(event) => {
                                        if (
                                          event.key === 'Enter' &&
                                          !event.nativeEvent.isComposing &&
                                          event.keyCode !== 229
                                        ) {
                                          event.preventDefault()
                                          checkEquation()
                                        }
                                      }}
                                      placeholder="number or fraction"
                                      autoComplete="off"
                                      spellCheck={false}
                                      className={cn(
                                        'h-9 w-44 border-2 bg-background px-2.5 font-mono text-[14px] text-foreground placeholder:text-muted/60 focus:outline-none',
                                        fieldClass,
                                      )}
                                    />
                                  )}
                                  {mark === 'ok' && (
                                    <span className="flex items-center gap-1 font-display text-[10px] tracking-[0.1em] text-accent uppercase">
                                      <Check className="size-3.5" aria-hidden="true" />
                                      Correct
                                    </span>
                                  )}
                                  {mark === 'first' && (
                                    <span className="flex items-center gap-1 font-display text-[10px] tracking-[0.1em] text-destructive uppercase">
                                      <X className="size-3.5" aria-hidden="true" />
                                      First error
                                    </span>
                                  )}
                                  {mark === 'bad' && (
                                    <span className="flex items-center gap-1 font-display text-[10px] tracking-[0.1em] text-destructive uppercase">
                                      <X className="size-3.5" aria-hidden="true" />
                                      Wrong
                                    </span>
                                  )}
                                </div>
                                {mark === 'first' && <p className="mt-2 text-[13px] leading-relaxed text-muted">{step.hint}</p>}
                              </div>
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ol>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <PixelButton onClick={checkEquation}>
                      <Check className="size-3.5" aria-hidden="true" />
                      Check my work
                    </PixelButton>
                    <PixelButton variant="ghost" onClick={clearEquations}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Clear
                    </PixelButton>
                  </div>

                  <p
                    aria-live="polite"
                    className={cn('mt-3 min-h-5 text-[13px] leading-relaxed', toneClass(equationNote?.tone))}
                  >
                    {equationNote?.text ?? ''}
                  </p>
                </div>
              )}

              {tab === 'log' && (
                <div>
                  <SectionLabel>My answers</SectionLabel>
                  {log.length === 0 ? (
                    <p className="mt-3 border-2 border-dashed border-border bg-background/60 p-4 text-[13px] leading-relaxed text-muted">
                      Nothing saved yet. Predict a turning point, check an equation or save an explanation and it will land
                      here.
                    </p>
                  ) : (
                    <ol className="mt-3 flex flex-col gap-2">
                      {savedLog.map((entry) => (
                        <li key={entry.id} className="border-2 border-border bg-background/60 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                              {entry.activity}
                            </span>
                            {entry.correct === undefined ? (
                              <Tag>Saved</Tag>
                            ) : entry.correct ? (
                              <Tag tone="accent">
                                <Check className="size-3" aria-hidden="true" />
                                Correct
                              </Tag>
                            ) : (
                              <Tag tone="danger">
                                <X className="size-3" aria-hidden="true" />
                                Review
                              </Tag>
                            )}
                          </div>
                          <p className="mt-2 text-[13px] leading-relaxed text-muted">{entry.prompt}</p>
                          <p className="mt-1 font-mono text-[13px] leading-relaxed text-chalk">{entry.answer}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </Panel>

          <aside className="flex flex-col gap-4">
            <Panel className="p-5">
              <div className="flex items-center gap-2.5">
                <SageFace size="sm" />
                <div>
                  <SectionLabel>Sage&apos;s nudge</SectionLabel>
                  <p className="mt-1.5 font-display text-[10px] tracking-[0.12em] text-foreground uppercase">
                    {TAB_HINT[tab].kicker}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">{TAB_HINT[tab].text}</p>
            </Panel>

            <div className="grid grid-cols-2 gap-3">
              <MiniStat label="XP" value={String(xp)} />
              <MiniStat label="Saved" value={String(log.length)} />
              <MiniStat label="Correct" value={String(correctCount)} />
              <MiniStat label="Checked" value={String(scored.length)} />
            </div>

            <Panel className="p-5">
              <h2 className="font-display text-[11px] tracking-wide text-foreground uppercase">Three tools</h2>
              <ul className="mt-3 flex flex-col gap-2 text-[13px] leading-relaxed text-muted">
                {['Graphs — shape y = ax² + bx + c', 'Equations — clear one variable first', 'My answers — your saved guesses'].map(
                  (item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-[9px] size-1.5 shrink-0 bg-primary" aria-hidden="true" />
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </Panel>
          </aside>
        </div>
      </main>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-border bg-surface p-3">
      <span className="font-display text-[13px] text-foreground">{value}</span>
      <span className="mt-1.5 block font-display text-[9px] tracking-[0.14em] text-muted uppercase">{label}</span>
    </div>
  )
}
