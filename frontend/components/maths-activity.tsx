'use client'

import { useState } from 'react'
import { Check, Eye, RotateCcw, X } from 'lucide-react'
import type { WorldRound } from '@/lib/gym-worlds'
import { ActivityFrame, ActivityResult, type ActivityOutcome } from '@/components/activity-frame'
import { PixelButton, SectionLabel, Tag } from '@/components/kit'
import { QuadraticPlot, formatNumber, formatQuadratic } from '@/components/quadratic-plot'
import { cn } from '@/lib/utils'

interface RoundProps {
  round: WorldRound
  onExit: () => void
  onCleared: (id: string) => void
}

export function MathsActivity({ round, onExit, onCleared }: RoundProps) {
  return (
    <ActivityFrame round={round} worldLabel="Maths gym" onExit={onExit}>
      {round.activity === 'turning-point' ? (
        <TurningPointRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : round.activity === 'equations' ? (
        <EquationRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : round.activity === 'roots' ? (
        <RootsRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : (
        <BuildRound round={round} onExit={onExit} onCleared={onCleared} />
      )}
    </ActivityFrame>
  )
}

/* ------------------------------------------------------------------ */
/* 01 · Parabola Hill — predict the turning point                      */
/* ------------------------------------------------------------------ */

const TURNING_POINT_ROUNDS = [
  { a: 1, b: -4, c: 1 }, // (2, −3)
  { a: -1, b: 2, c: 4 }, // (1, 5)
  { a: 1, b: 2, c: -2 }, // (−1, −3)
]

function TurningPointRound({ round, onExit, onCleared }: RoundProps) {
  const [index, setIndex] = useState(0)
  const [guess, setGuess] = useState<[number, number] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<boolean[]>([])
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const q = TURNING_POINT_ROUNDS[index]
  const h = -q.b / (2 * q.a)
  const k = q.c - (q.b * q.b) / (4 * q.a)
  const lastResult = results.length ? results[results.length - 1] : null

  function reveal() {
    if (!guess || revealed) return
    const right = Math.hypot(guess[0] - h, guess[1] - k) <= 0.8
    setResults((prev) => [...prev, right])
    setRevealed(true)
  }

  function next() {
    if (index + 1 < TURNING_POINT_ROUNDS.length) {
      setIndex(index + 1)
      setGuess(null)
      setRevealed(false)
      return
    }
    const correct = results.filter(Boolean).length
    const passed = correct >= 2
    setOutcome({
      passed,
      correct,
      total: TURNING_POINT_ROUNDS.length,
      note: passed
        ? `You read the tip straight from the equation — ${correct} of ${TURNING_POINT_ROUNDS.length} landed. Remember the recipe: x = −b / 2a, then put that x back in to get y.`
        : `The tip always sits at x = −b / 2a, then substitute that x back for y. You landed ${correct} of ${TURNING_POINT_ROUNDS.length} — give it another run.`,
    })
  }

  function replay() {
    setIndex(0)
    setGuess(null)
    setRevealed(false)
    setResults([])
    setOutcome(null)
  }

  if (outcome) {
    return <ActivityResult round={round} outcome={outcome} onRetry={replay} onExit={onExit} onCleared={() => onCleared(round.id)} />
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Predict the turning point</SectionLabel>
          <p className="mt-2 font-display text-lg leading-relaxed text-primary md:text-xl">{formatQuadratic(q.a, q.b, q.c)}</p>
        </div>
        <Tag tone="primary">
          {index + 1} / {TURNING_POINT_ROUNDS.length}
        </Tag>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        {revealed
          ? 'Compare the gold turning point with your red mark.'
          : 'Read a, b and c, then tap the grid where you think the tip of the curve sits.'}
      </p>

      <div className="mt-3">
        <QuadraticPlot
          a={q.a}
          b={q.b}
          c={q.c}
          extra={null}
          guess={guess}
          picking={!revealed}
          onPick={(x, y) => {
            if (!revealed) setGuess([x, y])
          }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!revealed ? (
          <>
            <PixelButton size="sm" onClick={reveal} disabled={!guess}>
              <Eye className="size-3.5" aria-hidden="true" />
              Reveal turning point
            </PixelButton>
            <PixelButton variant="ghost" size="sm" onClick={() => setGuess(null)} disabled={!guess}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Clear mark
            </PixelButton>
          </>
        ) : (
          <PixelButton size="sm" onClick={next}>
            {index + 1 < TURNING_POINT_ROUNDS.length ? 'Next parabola' : 'See result'}
          </PixelButton>
        )}
        <p
          aria-live="polite"
          className={cn(
            'min-w-0 flex-1 text-[13px] leading-relaxed',
            revealed ? (lastResult ? 'text-accent' : 'text-destructive') : 'text-muted',
          )}
        >
          {revealed
            ? lastResult
              ? `Correct — the turning point is (${formatNumber(h)}, ${formatNumber(k)}).`
              : `Not quite — the turning point is (${formatNumber(h)}, ${formatNumber(k)}). x = −b / 2a gives ${formatNumber(h)}.`
            : guess
              ? `Mark placed at (${formatNumber(guess[0])}, ${formatNumber(guess[1])}). Reveal when ready.`
              : 'No mark yet.'}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 02 · The Balance Bench — solve a pair step by step                  */
/* ------------------------------------------------------------------ */

interface EquationStep {
  question: string
  expected: string
  hint: string
  options?: string[]
}

const EQUATION_ROUND: { title: string; steps: EquationStep[] } = {
  title: 'Solve x + y = 7 and x − y = 1',
  steps: [
    {
      question: 'Which move removes y?',
      expected: 'Add the equations',
      hint: 'Look at +y and −y — adding the equations cancels y.',
      options: ['Subtract them', 'Add the equations', 'Multiply them'],
    },
    {
      question: 'After that move, 2x =',
      expected: '8',
      hint: 'Add the right-hand sides, 7 and 1.',
    },
    {
      question: 'So x =',
      expected: '4',
      hint: 'Divide both sides by 2.',
    },
    {
      question: 'Using x + y = 7, y =',
      expected: '3',
      hint: 'y is 7 minus x.',
    },
  ],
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

function EquationRound({ round, onExit, onCleared }: RoundProps) {
  const [answers, setAnswers] = useState<string[]>(() => EQUATION_ROUND.steps.map(() => ''))
  const [marks, setMarks] = useState<boolean[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  function setAnswer(index: number, value: string) {
    setAnswers((prev) => prev.map((item, i) => (i === index ? value : item)))
    setNote(null)
  }

  function check() {
    const result = EQUATION_ROUND.steps.map((step, i) => {
      const value = answers[i].trim()
      if (step.options) return value === step.expected
      if (!value || value.includes('x')) return false
      const given = parseValue(value)
      const expected = parseValue(step.expected)
      return given !== null && expected !== null && Math.abs(given - expected) < 1e-9
    })
    setMarks(result)
    const firstWrong = result.indexOf(false)
    if (firstWrong < 0) {
      setNote(null)
      setOutcome({
        passed: true,
        correct: result.length,
        total: result.length,
        note: 'Every move was right: add to clear y, 2x = 8, so x = 4 and y = 3. Check it: 4 + 3 = 7 and 4 − 3 = 1.',
      })
    } else {
      setNote(`Step ${firstWrong + 1} is where it first goes wrong. ${EQUATION_ROUND.steps[firstWrong].hint}`)
    }
  }

  function replay() {
    setAnswers(EQUATION_ROUND.steps.map(() => ''))
    setMarks(null)
    setNote(null)
    setOutcome(null)
  }

  if (outcome) {
    return <ActivityResult round={round} outcome={outcome} onRetry={replay} onExit={onExit} onCleared={() => onCleared(round.id)} />
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Solve step by step</SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">{EQUATION_ROUND.title}</h2>
        </div>
        <Tag tone="primary">4 steps</Tag>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        One move at a time. Leave answers as whole numbers or fractions like 5/3.
      </p>

      <ol className="mt-4 flex flex-col gap-3">
        {EQUATION_ROUND.steps.map((step, i) => {
          const mark = marks?.[i]
          const fieldClass =
            mark === undefined
              ? 'border-border-strong focus:border-primary'
              : mark
                ? 'border-accent'
                : 'border-destructive'
          return (
            <li key={step.question}>
              <div className="border-2 border-border bg-background/60 p-3">
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center border-2 border-border-strong bg-surface-2 font-display text-[11px] text-muted">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`maths-gym-step-${i}`} className="block text-[14px] leading-relaxed text-foreground">
                      {step.question}
                    </label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {step.options ? (
                        <select
                          id={`maths-gym-step-${i}`}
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
                          id={`maths-gym-step-${i}`}
                          value={answers[i]}
                          onChange={(event) => setAnswer(i, event.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          className={cn(
                            'h-9 w-32 border-2 bg-background px-2.5 font-mono text-[14px] text-foreground placeholder:text-muted/60 focus:outline-none',
                            fieldClass,
                          )}
                        />
                      )}
                      {mark === true && <Check className="size-4 text-accent" aria-label="Correct" />}
                      {mark === false && <X className="size-4 text-destructive" aria-label="Not right yet" />}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-border pt-4">
        <PixelButton size="sm" onClick={check}>
          <Check className="size-3.5" aria-hidden="true" />
          Check my steps
        </PixelButton>
        <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', note ? 'text-destructive' : 'text-muted')}>
          {note ?? 'Fill every step, then check the whole chain at once.'}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 03 · Root Orchard — where does the curve cross y = 0?               */
/* ------------------------------------------------------------------ */

const ROOT_ROUNDS = [
  {
    a: 1,
    b: -5,
    c: 6,
    options: ['x = 2 and x = 3', 'x = −2 and x = −3', 'x = 1 and x = 6', 'Nowhere'],
    answer: 0,
    why: 'x² − 5x + 6 = (x − 2)(x − 3), so the curve cuts the axis at 2 and 3.',
  },
  {
    a: 1,
    b: 1,
    c: -6,
    options: ['x = 2 and x = −3', 'x = 3 and x = −2', 'x = 6 and x = −1', 'Nowhere'],
    answer: 0,
    why: 'x² + x − 6 = (x + 3)(x − 2), so the crossings sit at −3 and 2.',
  },
  {
    a: 1,
    b: 0,
    c: 4,
    options: ['x = 2 and x = −2', 'x = 4 and x = −4', 'Nowhere — it floats above zero', 'x = 0'],
    answer: 2,
    why: 'x² + 4 can never equal zero for a real x — the whole curve sits above the axis.',
  },
]

function RootsRound({ round, onExit, onCleared }: RoundProps) {
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const q = ROOT_ROUNDS[index]
  const right = chosen !== null && chosen === q.answer
  const lastStep = index === ROOT_ROUNDS.length - 1

  function choose(option: number) {
    if (chosen !== null) return
    setChosen(option)
    setResults((prev) => [...prev, option === q.answer])
  }

  function next() {
    if (!lastStep) {
      setIndex(index + 1)
      setChosen(null)
      return
    }
    const correct = results.filter(Boolean).length
    const passed = correct >= 2
    setOutcome({
      passed,
      correct,
      total: ROOT_ROUNDS.length,
      note: passed
        ? `Roots are just the x-values where y = 0. You read ${correct} of ${ROOT_ROUNDS.length} graphs correctly — look for the labelled crossings, and trust a curve that never lands on the axis.`
        : `Roots are where y = 0. Look at the labelled crossings, and if the curve never reaches the axis there are none. You read ${correct} of ${ROOT_ROUNDS.length} correctly.`,
    })
  }

  function replay() {
    setIndex(0)
    setChosen(null)
    setResults([])
    setOutcome(null)
  }

  if (outcome) {
    return <ActivityResult round={round} outcome={outcome} onRetry={replay} onExit={onExit} onCleared={() => onCleared(round.id)} />
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Read the graph</SectionLabel>
          <p className="mt-2 font-display text-lg leading-relaxed text-primary md:text-xl">{formatQuadratic(q.a, q.b, q.c)}</p>
        </div>
        <Tag tone="primary">
          {index + 1} / {ROOT_ROUNDS.length}
        </Tag>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Where does this curve cross the x-axis — the line where y is zero?
      </p>

      <div className="mt-3">
        <QuadraticPlot a={q.a} b={q.b} c={q.c} extra={null} guess={null} picking={false} onPick={() => {}} />
      </div>

      <div role="group" aria-label="Root options" className="mt-3 grid gap-2 sm:grid-cols-2">
        {q.options.map((option, i) => (
          <button
            key={option}
            type="button"
            disabled={chosen !== null}
            onClick={() => choose(i)}
            className={cn(
              'flex items-center gap-2.5 border-2 px-3 py-2.5 text-left font-display text-[11px] leading-relaxed tracking-wide uppercase',
              chosen === null && 'cursor-pointer border-border-strong bg-background text-foreground hover:border-primary hover:text-primary',
              chosen !== null && i === q.answer && 'border-accent bg-accent/10 text-foreground',
              chosen !== null && i !== q.answer && chosen === i && 'border-destructive bg-destructive/10 text-foreground',
              chosen !== null && i !== q.answer && chosen !== i && 'border-border bg-background text-muted opacity-60',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-2 shrink-0 border-2',
                chosen !== null && i === q.answer
                  ? 'border-accent bg-accent'
                  : chosen === i
                    ? 'border-destructive bg-destructive'
                    : 'border-muted/60',
              )}
            />
            {option}
          </button>
        ))}
      </div>

      {chosen !== null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PixelButton size="sm" onClick={next}>
            {lastStep ? 'See result' : 'Next graph'}
          </PixelButton>
          <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', right ? 'text-accent' : 'text-destructive')}>
            {right ? 'Right — ' : 'Not this one. '}
            {q.why}
          </p>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* ★ · The Championship — build a curve from its clues                 */
/* ------------------------------------------------------------------ */

const BUILD_COEFFS: { key: 'a' | 'b' | 'c'; hint: string; min: number; max: number; step: number }[] = [
  { key: 'a', hint: 'width & direction', min: -2, max: 2, step: 0.5 },
  { key: 'b', hint: 'slide', min: -10, max: 8, step: 1 },
  { key: 'c', hint: 'y-intercept', min: -8, max: 6, step: 1 },
]

function BuildRound({ round, onExit, onCleared }: RoundProps) {
  const [coeffs, setCoeffs] = useState({ a: 1, b: 0, c: 0 })
  const [note, setNote] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const { a, b, c } = coeffs
  const h = -b / (2 * a)
  const k = c - (b * b) / (4 * a)
  const clues = [
    { label: 'Opens upward', hint: 'a, the number in front of x², must be positive.', ok: a > 0 },
    {
      label: 'Turns at (1, −4)',
      hint: 'The tip sits at x = −b / 2a — then check the y value.',
      ok: Math.abs(h - 1) < 1e-6 && Math.abs(k + 4) < 1e-6,
    },
    { label: 'Crosses the y-axis at (0, −3)', hint: 'When x is zero, y is simply c.', ok: c === -3 },
  ]
  const satisfied = clues.filter((clue) => clue.ok).length

  function setCoefficient(key: 'a' | 'b' | 'c', value: number) {
    setNote(null)
    setCoeffs((prev) => {
      const next = key === 'a' && value === 0 ? (prev.a > 0 ? 0.5 : -0.5) : value
      return { ...prev, [key]: next }
    })
  }

  function check() {
    if (satisfied === clues.length) {
      setOutcome({
        passed: true,
        correct: clues.length,
        total: clues.length,
        note: 'That is the curve: y = x² − 2x − 3. It opens upward, turns at (1, −4) and crosses the y-axis at −3.',
      })
    } else {
      const missing = clues.filter((clue) => !clue.ok)
      setNote(
        `${missing.length} clue${missing.length > 1 ? 's' : ''} still off: ${missing
          .map((clue) => clue.label.toLowerCase())
          .join(', ')}. ${missing[0].hint}`,
      )
    }
  }

  function replay() {
    setCoeffs({ a: 1, b: 0, c: 0 })
    setNote(null)
    setOutcome(null)
  }

  if (outcome) {
    return <ActivityResult round={round} outcome={outcome} onRetry={replay} onExit={onExit} onCleared={() => onCleared(round.id)} />
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Build the curve</SectionLabel>
          <p className="mt-2 font-display text-lg leading-relaxed text-primary md:text-xl">{formatQuadratic(a, b, c)}</p>
        </div>
        <Tag tone={satisfied === clues.length ? 'accent' : 'primary'}>
          {satisfied} / {clues.length} clues met
        </Tag>
      </div>

      <ul className="mt-3 flex flex-col gap-2">
        {clues.map((clue) => (
          <li
            key={clue.label}
            className={cn(
              'flex items-center gap-2.5 border-2 px-3 py-2 text-[13px] leading-relaxed',
              clue.ok ? 'border-accent bg-accent/10 text-foreground' : 'border-border bg-background/60 text-muted',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex size-4 shrink-0 items-center justify-center border-2',
                clue.ok ? 'border-accent bg-accent text-accent-foreground' : 'border-border-strong',
              )}
            >
              {clue.ok && <Check className="size-3" />}
            </span>
            <span>
              {clue.label}
              <span className="sr-only">{clue.ok ? ' — met' : ' — not met yet'}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-3">
        <QuadraticPlot a={a} b={b} c={c} extra={null} guess={null} picking={false} onPick={() => {}} />
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {BUILD_COEFFS.map((item) => (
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
              step={item.step}
              value={coeffs[item.key]}
              aria-label={`${item.key}, ${item.hint}`}
              onChange={(event) => setCoefficient(item.key, Number(event.target.value))}
              className="mt-2 w-full cursor-pointer accent-primary"
            />
          </label>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          { label: 'tip x', value: formatNumber(h) },
          { label: 'tip y', value: formatNumber(k) },
          { label: 'y-intercept', value: formatNumber(c) },
        ].map((fact) => (
          <div key={fact.label} className="border-2 border-border bg-surface-2 px-3 py-2">
            <p className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">{fact.label}</p>
            <p className="mt-1 font-display text-[15px] text-chalk tabular-nums">{fact.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-border pt-4">
        <PixelButton size="sm" onClick={check}>
          <Check className="size-3.5" aria-hidden="true" />
          Check my curve
        </PixelButton>
        <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', note ? 'text-destructive' : 'text-muted')}>
          {note ?? 'Move a, b and c until all three clues are ticked, then lock it in.'}
        </p>
      </div>
    </div>
  )
}
