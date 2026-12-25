'use client'

import { useState } from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import type { WorldRound } from '@/lib/gym-worlds'
import { ActivityFrame, ActivityResult, type ActivityOutcome } from '@/components/activity-frame'
import { PixelButton, SectionLabel, Tag } from '@/components/kit'
import { cn } from '@/lib/utils'

interface RoundProps {
  round: WorldRound
  onExit: () => void
  onCleared: (id: string) => void
}

export function CodingActivity({ round, onExit, onCleared }: RoundProps) {
  return (
    <ActivityFrame round={round} worldLabel="Coding gym" onExit={onExit}>
      {round.activity === 'loops' ? (
        <LoopRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : round.activity === 'bugs' ? (
        <BugRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : round.activity === 'trace' ? (
        <TraceRound round={round} onExit={onExit} onCleared={onCleared} />
      ) : (
        <ShipRound round={round} onExit={onExit} onCleared={onCleared} />
      )}
    </ActivityFrame>
  )
}

function CodeLines({ lines, blank }: { lines: string[]; blank?: string | null }) {
  return (
    <pre className="mt-3 overflow-x-auto border-2 border-border-strong bg-screen p-3 font-mono text-[13px] leading-relaxed text-chalk">
      {lines.map((line, i) => (
        <div key={i} className="flex gap-3">
          <span aria-hidden="true" className="w-4 shrink-0 text-right text-muted/60 select-none">
            {i + 1}
          </span>
          {line === '___' ? (
            <span className="whitespace-pre bg-primary/20 px-1 text-primary">{blank ?? '____________'}</span>
          ) : (
            <span className="whitespace-pre">{line}</span>
          )}
        </div>
      ))}
    </pre>
  )
}

/* ------------------------------------------------------------------ */
/* 01 · Loop Foundry — choose the missing loop line                    */
/* ------------------------------------------------------------------ */

interface LoopTask {
  prompt: string
  code: string[]
  options: string[]
  answer: number
  why: string
}

const LOOP_TASKS: LoopTask[] = [
  {
    prompt: 'adds up every number in the list',
    code: ['function total(numbers) {', '  let sum = 0;', '  ___ {', '    sum += number;', '  }', '  return sum;', '}'],
    options: ['for (const number of numbers)', 'for (let i = 0; i < numbers.length; i++)', 'while (number)'],
    answer: 0,
    why: 'for…of hands you each value directly in number — exactly what sum += number needs.',
  },
  {
    prompt: 'walks the list backwards, starting from the last item',
    code: ['function reverse(list) {', '  const out = [];', '  ___ {', '    out.push(list[i]);', '  }', '  return out;', '}'],
    options: [
      'for (let i = 0; i < list.length; i++)',
      'for (let i = list.length - 1; i >= 0; i--)',
      'for (const i of list.length)',
    ],
    answer: 1,
    why: 'Starting at list.length − 1 and counting down to 0 visits the last item first.',
  },
  {
    prompt: 'halves a number again and again until nothing is left',
    code: ['function stepsToZero(n) {', '  let steps = 0;', '  ___ {', '    n = Math.floor(n / 2);', '    steps++;', '  }', '  return steps;', '}'],
    options: ['for (let n = 0; n > 0; n--)', 'while (n < 0)', 'while (n > 0)'],
    answer: 2,
    why: 'Keep going while n is still above zero. When it reaches 0, the loop stops.',
  },
]

function LoopRound({ round, onExit, onCleared }: RoundProps) {
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const task = LOOP_TASKS[index]
  const lastStep = index === LOOP_TASKS.length - 1

  function choose(option: number) {
    if (chosen !== null) return
    setChosen(option)
    setResults((prev) => [...prev, option === task.answer])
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
      total: LOOP_TASKS.length,
      note: passed
        ? `You picked the right loop ${correct} of ${LOOP_TASKS.length} times. Match the loop to the job: for…of for values, a counting-down for for reverse, while for “until a condition changes”.`
        : `Loops are recipes: for…of hands you values, a for with an index walks positions, and while repeats until the condition turns false. You got ${correct} of ${LOOP_TASKS.length} — try again.`,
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

  const right = chosen !== null && chosen === task.answer

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Fill the blank</SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">
            This function {task.prompt}.
          </h2>
        </div>
        <Tag tone="primary">
          {index + 1} / {LOOP_TASKS.length}
        </Tag>
      </div>

      <CodeLines lines={task.code} blank={chosen !== null ? task.options[chosen] : null} />

      <div role="group" aria-label="Loop line options" className="mt-3 flex flex-col gap-2">
        {task.options.map((option, i) => (
          <button
            key={option}
            type="button"
            disabled={chosen !== null}
            onClick={() => choose(i)}
            className={cn(
              'flex items-center gap-2.5 border-2 px-3 py-2.5 text-left font-mono text-[13px] leading-relaxed',
              chosen === null && 'cursor-pointer border-border-strong bg-background text-chalk hover:border-primary hover:text-primary',
              chosen !== null && i === task.answer && 'border-accent bg-accent/10 text-foreground',
              chosen !== null && i !== task.answer && chosen === i && 'border-destructive bg-destructive/10 text-foreground',
              chosen !== null && i !== task.answer && chosen !== i && 'border-border bg-background text-muted opacity-60',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-2 shrink-0 border-2',
                chosen !== null && i === task.answer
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
            {lastStep ? 'See result' : 'Next function'}
          </PixelButton>
          <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', right ? 'text-accent' : 'text-destructive')}>
            {right ? 'Right — ' : 'Not this one. '}
            {task.why}
          </p>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 02 · Bug Bazaar — click the line that breaks the function           */
/* ------------------------------------------------------------------ */

interface BugTask {
  prompt: string
  lines: string[]
  bug: number
  why: string
}

const BUG_TASKS: BugTask[] = [
  {
    prompt: 'findLargest should return the biggest number. Click the line that breaks it.',
    lines: [
      'function findLargest(numbers) {',
      '  let largest = numbers[0];',
      '  for (const number of numbers) {',
      '    if (number < largest) {',
      '      largest = number;',
      '    }',
      '  }',
      '  return largest;',
      '}',
    ],
    bug: 3,
    why: 'Line 4 uses < instead of >, so it keeps swapping in smaller values. It should be: if (number > largest).',
  },
  {
    prompt: 'total should add every item. Click the line that runs one step too far.',
    lines: [
      'function total(numbers) {',
      '  let sum = 0;',
      '  for (let i = 0; i <= numbers.length; i++) {',
      '    sum += numbers[i];',
      '  }',
      '  return sum;',
      '}',
    ],
    bug: 2,
    why: 'Line 3 runs while i <= numbers.length, so the final pass reads undefined and sum becomes NaN. Use i < numbers.length.',
  },
  {
    prompt: 'findSmallest should work even when every number is negative. Click the line that breaks it.',
    lines: [
      'function findSmallest(numbers) {',
      '  let smallest = 0;',
      '  for (const number of numbers) {',
      '    if (number < smallest) {',
      '      smallest = number;',
      '    }',
      '  }',
      '  return smallest;',
      '}',
    ],
    bug: 1,
    why: 'Line 2 starts smallest at 0, so negative numbers never beat it. Start at numbers[0] instead.',
  },
]

function BugRound({ round, onExit, onCleared }: RoundProps) {
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const task = BUG_TASKS[index]
  const lastStep = index === BUG_TASKS.length - 1

  function choose(line: number) {
    if (chosen !== null) return
    setChosen(line)
    setResults((prev) => [...prev, line === task.bug])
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
      total: BUG_TASKS.length,
      note: passed
        ? `You spotted ${correct} of ${BUG_TASKS.length} bugs on the first look. That is the skill: read a condition and ask what happens on the edge case — the last item, the negative number, the equal value.`
        : `Bugs hide in boundaries and starting values. Read each condition out loud: does it include one item too many, or start with the wrong value? You spotted ${correct} of ${BUG_TASKS.length}.`,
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

  const right = chosen !== null && chosen === task.bug

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionLabel>Find the bug</SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">{task.prompt}</h2>
        </div>
        <Tag tone="primary">
          {index + 1} / {BUG_TASKS.length}
        </Tag>
      </div>

      <div className="mt-3 overflow-x-auto border-2 border-border-strong bg-screen p-2">
        <ol className="font-mono text-[13px] leading-relaxed">
          {task.lines.map((line, i) => {
            const isBug = i === task.bug
            const state = chosen === null ? 'idle' : isBug ? 'bug' : chosen === i ? 'wrong' : 'dim'
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={chosen !== null}
                  onClick={() => choose(i)}
                  aria-label={`Line ${i + 1}: ${line}`}
                  className={cn(
                    'flex w-full items-center gap-3 px-2 py-1 text-left',
                    state === 'idle' && 'cursor-pointer text-chalk hover:bg-surface-2 hover:text-primary',
                    state === 'bug' && 'bg-accent/15 text-foreground',
                    state === 'wrong' && 'bg-destructive/15 text-foreground',
                    state === 'dim' && 'text-muted/60',
                  )}
                >
                  <span aria-hidden="true" className="w-4 shrink-0 text-right text-muted/60 select-none">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre">{line}</span>
                  {state === 'bug' && <Check className="ml-auto size-4 shrink-0 text-accent" aria-hidden="true" />}
                  {state === 'wrong' && <X className="ml-auto size-4 shrink-0 text-destructive" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {chosen !== null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PixelButton size="sm" onClick={next}>
            {lastStep ? 'See result' : 'Next bug'}
          </PixelButton>
          <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', right ? 'text-accent' : 'text-destructive')}>
            {right ? 'Found it. ' : 'Not that line. '}
            {task.why}
          </p>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 03 · Trace Dojo — type what the program prints                      */
/* ------------------------------------------------------------------ */

interface TraceTask {
  code: string[]
  answer: string
  why: string
}

const TRACE_TASKS: TraceTask[] = [
  {
    code: ['let x = 1;', 'for (let i = 0; i < 4; i++) {', '  x = x * 2;', '}', 'console.log(x);'],
    answer: '16',
    why: 'x doubles four times: 1 → 2 → 4 → 8 → 16.',
  },
  {
    code: [
      'const nums = [3, 8, 5, 12];',
      'let count = 0;',
      'for (const n of nums) {',
      '  if (n > 5) count++;',
      '}',
      'console.log(count);',
    ],
    answer: '2',
    why: 'Only 8 and 12 are greater than 5, so count ends at 2.',
  },
  {
    code: [
      'function f(n) {',
      '  let total = 0;',
      '  for (let i = 1; i <= n; i++) {',
      '    total += i;',
      '  }',
      '  return total;',
      '}',
      'console.log(f(5));',
    ],
    answer: '15',
    why: 'The loop adds 1 + 2 + 3 + 4 + 5, which is 15.',
  },
]

function sameOutput(given: string, expected: string) {
  const left = given.trim().replace(/\s+/g, '')
  const right = expected.trim().replace(/\s+/g, '')
  if (!left) return false
  if (left.toLowerCase() === right.toLowerCase()) return true
  const a = Number(left)
  const b = Number(right)
  return Number.isFinite(a) && Number.isFinite(b) && a === b
}

function TraceRound({ round, onExit, onCleared }: RoundProps) {
  const [index, setIndex] = useState(0)
  const [value, setValue] = useState('')
  const [checked, setChecked] = useState<boolean | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  const task = TRACE_TASKS[index]
  const lastStep = index === TRACE_TASKS.length - 1
  const inputId = `trace-output-${index}`

  function check() {
    if (checked !== null) return
    const ok = sameOutput(value, task.answer)
    setChecked(ok)
    setResults((prev) => [...prev, ok])
  }

  function next() {
    if (!lastStep) {
      setIndex(index + 1)
      setValue('')
      setChecked(null)
      return
    }
    const correct = results.filter(Boolean).length
    const passed = correct >= 2
    setOutcome({
      passed,
      correct,
      total: TRACE_TASKS.length,
      note: passed
        ? `You traced ${correct} of ${TRACE_TASKS.length} programs correctly. Running code in your head — one iteration at a time — is what turns reading into understanding.`
        : `Trace one line at a time and write the value of each variable in the margin. You got ${correct} of ${TRACE_TASKS.length} — run it again.`,
    })
  }

  function replay() {
    setIndex(0)
    setValue('')
    setChecked(null)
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
          <SectionLabel>Predict the output</SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">
            What does this program print?
          </h2>
        </div>
        <Tag tone="primary">
          {index + 1} / {TRACE_TASKS.length}
        </Tag>
      </div>

      <CodeLines lines={task.code} />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
          Printed value
        </label>
        <input
          id={inputId}
          value={value}
          disabled={checked !== null}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault()
              check()
            }
          }}
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. 42"
          className={cn(
            'h-9 w-36 border-2 bg-background px-2.5 font-mono text-[14px] text-foreground placeholder:text-muted/60 focus:outline-none disabled:opacity-70',
            checked === null
              ? 'border-border-strong focus:border-primary'
              : checked
                ? 'border-accent'
                : 'border-destructive',
          )}
        />
        {checked === null ? (
          <PixelButton size="sm" onClick={check} disabled={!value.trim()}>
            <Check className="size-3.5" aria-hidden="true" />
            Check output
          </PixelButton>
        ) : (
          <PixelButton size="sm" onClick={next}>
            {lastStep ? 'See result' : 'Next program'}
          </PixelButton>
        )}
      </div>

      {checked !== null && (
        <p aria-live="polite" className={cn('mt-3 text-[13px] leading-relaxed', checked ? 'text-accent' : 'text-destructive')}>
          {checked ? 'Correct — ' : `Not quite — the output is ${task.answer}. `}
          {task.why}
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* ★ · Ship It Hall — write countEvens and pass every check            */
/* ------------------------------------------------------------------ */

const SHIP_STARTER = `function countEvens(numbers) {
  let count = 0;

  // loop through numbers and count the even ones

  return count;
}`

const SHIP_CHECKS: { label: string; test: RegExp }[] = [
  { label: 'Loops through the list', test: /for\s*\(|\.forEach\s*\(/ },
  { label: 'Tests whether a number is even', test: /%\s*2\s*===?\s*0/ },
  { label: 'Adds one to the count', test: /\+\+|\+=\s*1/ },
  { label: 'Returns the result', test: /return\s+[A-Za-z_$][\w$]*/ },
]

function ShipRound({ round, onExit, onCleared }: RoundProps) {
  const [code, setCode] = useState(SHIP_STARTER)
  const [marks, setMarks] = useState<boolean[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ActivityOutcome | null>(null)

  function update(next: string) {
    setCode(next)
    setMarks(null)
    setNote(null)
  }

  function check() {
    const result = SHIP_CHECKS.map((item) => item.test.test(code))
    setMarks(result)
    const missed = result.filter((ok) => !ok).length
    if (missed === 0) {
      setNote(null)
      setOutcome({
        passed: true,
        correct: result.length,
        total: result.length,
        note: 'All four checks pass. Readable names, a loop, an even test that uses % 2 === 0, and a single return — that is a function you can ship.',
      })
    } else {
      setNote(`${missed} check${missed > 1 ? 's' : ''} still failing. Read each failed line and ask what it is missing.`)
    }
  }

  function replay() {
    setCode(SHIP_STARTER)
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
          <SectionLabel>Write the function</SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-chalk md:text-lg">
            countEvens(numbers) — how many even numbers are in the list?
          </h2>
        </div>
        <Tag tone="primary">JavaScript</Tag>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Example: <span className="font-mono text-chalk">countEvens([2, 3, 4, 5, 6])</span> should return{' '}
        <span className="font-mono text-accent">3</span>. A number is even when <span className="font-mono text-chalk">n % 2 === 0</span>.
      </p>

      <div className="mt-3 overflow-hidden border-2 border-border-strong bg-screen">
        <textarea
          value={code}
          onChange={(event) => update(event.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label="Code editor for countEvens"
          rows={9}
          className="block w-full resize-y border-0 bg-screen px-3 py-3 font-mono text-[13px] leading-6 text-chalk caret-primary outline-none focus:bg-surface/40"
          style={{ tabSize: 2 }}
        />
      </div>

      <ul className="mt-3 flex flex-col gap-2">
        {SHIP_CHECKS.map((item, i) => {
          const state = marks ? (marks[i] ? 'pass' : 'fail') : 'ready'
          return (
            <li
              key={item.label}
              className={cn(
                'flex items-center justify-between gap-2 border-2 px-3 py-2 text-[13px] leading-relaxed',
                state === 'pass' && 'border-accent bg-accent/10 text-foreground',
                state === 'fail' && 'border-destructive bg-destructive/10 text-foreground',
                state === 'ready' && 'border-border bg-background/60 text-muted',
              )}
            >
              <span>
                {String(i + 1).padStart(2, '0')} · {item.label}
              </span>
              {state === 'pass' && <Check className="size-4 shrink-0 text-accent" aria-label="Passed" />}
              {state === 'fail' && <X className="size-4 shrink-0 text-destructive" aria-label="Not yet" />}
              {state === 'ready' && <Tag>Ready</Tag>}
            </li>
          )
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-border pt-4">
        <PixelButton size="sm" onClick={check}>
          <Check className="size-3.5" aria-hidden="true" />
          Run checks
        </PixelButton>
        <PixelButton variant="ghost" size="sm" onClick={replay}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Reset code
        </PixelButton>
        <p aria-live="polite" className={cn('min-w-0 flex-1 text-[13px] leading-relaxed', note ? 'text-destructive' : 'text-muted')}>
          {note ?? 'These checks read your structure — loop, even test, count and return.'}
        </p>
      </div>
    </div>
  )
}
