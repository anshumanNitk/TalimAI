'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Play, RotateCcw, X } from 'lucide-react'
import { CODING_PROBLEM, type CodingLanguage } from '@/lib/studio-data'
import type { Profile } from '@/lib/academy-data'
import { Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { StudioHeader } from '@/components/studio-header'
import { cn } from '@/lib/utils'

const LANGUAGES: { id: CodingLanguage; label: string }[] = [
  { id: 'python', label: 'Python' },
  { id: 'javascript', label: 'JavaScript' },
]

const LANGUAGE_NAME: Record<CodingLanguage, string> = { python: 'Python', javascript: 'JavaScript' }

function analyse(code: string, language: CodingLanguage): boolean[] {
  const initial = /largest\s*=\s*\w+\s*\[\s*0\s*\]/.test(code)
  const loop =
    language === 'python'
      ? /for\s+\w+\s+in\s+\w+\s*:/.test(code)
      : /for\s*\(\s*(?:const|let|var)\s+\w+\s+of\s+\w+/.test(code)
  const comparison =
    language === 'python'
      ? /if\s+\w+\s*>\s*largest\s*:/.test(code)
      : /if\s*\(\s*\w+\s*>\s*largest\s*\)/.test(code)
  const returned = /return\s+largest\b/.test(code)
  const core = loop && comparison && returned
  const zeroStart = /largest\s*=\s*0\b/.test(code)
  return [initial && core, initial && core && !zeroStart, core, initial && returned]
}

interface CodingStudioProps {
  profile: Profile
  xp: number
  onChangeTrack: () => void
  onEarnXp: (amount: number, note: string) => void
  onStartLesson?: () => void
  onOpenGymWorld?: () => void
  embedded?: boolean
}

export function CodingStudio({
  profile,
  xp,
  onChangeTrack,
  onEarnXp,
  onStartLesson,
  onOpenGymWorld,
  embedded = false,
}: CodingStudioProps) {
  const [language, setLanguage] = useState<CodingLanguage>('python')
  const [drafts, setDrafts] = useState<Record<CodingLanguage, string>>(() => ({ ...CODING_PROBLEM.starter }))
  const [checks, setChecks] = useState<boolean[] | null>(null)
  const [status, setStatus] = useState('Ready · Ctrl/⌘ + Enter to run')
  const [output, setOutput] = useState('Run the sample to see the demonstration output.')
  const [solved, setSolved] = useState(false)
  const caretRef = useRef<number | null>(null)
  const gutterRef = useRef<HTMLPreElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  const code = drafts[language]
  const gutter = useMemo(() => Array.from({ length: code.split('\n').length }, (_, i) => i + 1).join('\n'), [code])
  const passed = checks ? checks.filter(Boolean).length : 0

  useEffect(() => {
    if (caretRef.current === null || !editorRef.current) return
    editorRef.current.selectionStart = editorRef.current.selectionEnd = caretRef.current
    caretRef.current = null
  }, [code])

  function updateCode(next: string) {
    setDrafts((prev) => ({ ...prev, [language]: next }))
    if (checks) setChecks(null)
    setStatus('Ready · Ctrl/⌘ + Enter to run')
  }

  function placeCaret(next: string, caret: number) {
    caretRef.current = caret
    updateCode(next)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    const editor = event.currentTarget
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      submit()
      return
    }
    const start = editor.selectionStart
    const end = editor.selectionEnd
    if (event.key === 'Tab') {
      event.preventDefault()
      placeCaret(`${code.slice(0, start)}    ${code.slice(end)}`, start + 4)
      return
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      const lineStart = code.lastIndexOf('\n', start - 1) + 1
      const line = code.slice(lineStart, start)
      const indent = `${line.match(/^\s*/)?.[0] ?? ''}${/[:{]\s*$/.test(line) ? '    ' : ''}`
      if (!indent) return
      event.preventDefault()
      placeCaret(`${code.slice(0, start)}\n${indent}${code.slice(end)}`, start + 1 + indent.length)
    }
  }

  function submit() {
    const result = analyse(code, language)
    const count = result.filter(Boolean).length
    setChecks(result)
    setStatus(`Submitted · ${count}/${result.length} checks`)
    setOutput(
      `${count}/${result.length} demonstration checks passed.\n${
        count === result.length
          ? 'The expected loop, comparison and return structure is present.'
          : 'Inspect your initialization, comparison, loop and return logic.'
      }\n\nNote: these are structural checks, not actual ${LANGUAGE_NAME[language]} execution.`,
    )
    if (count === result.length && !solved) {
      setSolved(true)
      onEarnXp(CODING_PROBLEM.solvedXp, 'Code test suite passed')
    }
  }

  function runSample() {
    setChecks(null)
    setOutput(`Expected sample output: ${CODING_PROBLEM.example.output}\n\nDemo run only — execution is simulated.`)
    setStatus('Sample preview generated')
  }

  function resetDraft() {
    setDrafts((prev) => ({ ...prev, [language]: CODING_PROBLEM.starter[language] }))
    setChecks(null)
    setOutput('Draft reset. Run the sample to see the demonstration output.')
    setStatus('Draft reset')
  }

  function changeLanguage(next: CodingLanguage) {
    setLanguage(next)
    setChecks(null)
    setOutput(`Language changed to ${LANGUAGE_NAME[next]}. Review the starter template, then run or submit.`)
    setStatus(`${LANGUAGE_NAME[next]} draft loaded`)
  }

  const summary = checks
    ? `${passed}/${checks.length} visible checks passed. ${
        passed === checks.length
          ? 'The loop, comparison and return structure is all there.'
          : 'Review the failing cases and update your implementation.'
      }`
    : 'No submission yet. Run the sample or submit to see evidence.'

  return (
    <div className="min-h-dvh bg-background bg-dither">
      {!embedded && (
        <StudioHeader
          tag="Coding · Logic & code"
          profile={profile}
          xp={xp}
          onChangeTrack={onChangeTrack}
          onStartLesson={onStartLesson}
          onOpenMap={onOpenGymWorld}
        />
      )}

      <main className="mx-auto w-full max-w-6xl px-5 py-8 md:px-8 md:py-10">
        <div className="flex flex-col gap-3">
          <SectionLabel>Coding studio</SectionLabel>
          <h1 className="text-balance font-display text-2xl leading-snug text-foreground md:text-3xl">
            Code, run, understand.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            Keep the problem, your editor and the test evidence side by side. Run the sample as often as you like, then
            submit to the four checks.
          </p>
        </div>

        <div className="mt-7 grid items-start gap-3 min-[880px]:grid-cols-[minmax(0,215px)_minmax(0,1fr)_minmax(0,195px)] lg:gap-4 lg:grid-cols-[minmax(0,230px)_minmax(0,1fr)_minmax(0,220px)] xl:grid-cols-[minmax(0,260px)_minmax(0,1fr)_minmax(0,240px)]">
          <Panel className="p-4">
            <div className="flex items-center justify-between gap-2">
              <SectionLabel>Problem brief · {CODING_PROBLEM.number}</SectionLabel>
              <Tag tone="primary">Coding</Tag>
            </div>
            <h2 className="mt-2 font-display text-[15px] leading-relaxed text-foreground">{CODING_PROBLEM.title}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{CODING_PROBLEM.brief}</p>

            <div className="mt-3 border-2 border-dashed border-border-strong bg-background/60 p-3 font-mono text-[12px] leading-relaxed text-chalk">
              <p className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">Example</p>
              <p className="mt-1.5">
                Input: <span className="text-accent">{CODING_PROBLEM.example.input}</span>
              </p>
              <p>
                Output: <span className="text-primary">{CODING_PROBLEM.example.output}</span>
              </p>
            </div>

            <SectionLabel className="mt-4">What to consider</SectionLabel>
            <ul className="mt-2 flex flex-col gap-1.5 text-[13px] leading-relaxed text-muted">
              {CODING_PROBLEM.considerations.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-[9px] size-1.5 shrink-0 bg-primary" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 border-2 border-primary bg-primary/10 p-3">
              <p className="flex items-center gap-2 font-display text-[9px] tracking-[0.14em] text-primary uppercase">
                <SageFace size="sm" className="size-6" />
                Sage&apos;s hint
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-chalk">{CODING_PROBLEM.hint}</p>
            </div>
          </Panel>

          <Panel className="min-w-0 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <SectionLabel>Editor · local draft</SectionLabel>
                <h2 className="mt-1.5 font-display text-base leading-relaxed text-foreground">Your solution</h2>
              </div>
              <div className="flex items-center gap-2">
                <Tag>Demo runner</Tag>
                <label htmlFor="coding-language" className="sr-only">
                  Language
                </label>
                <select
                  id="coding-language"
                  value={language}
                  onChange={(event) => changeLanguage(event.target.value as CodingLanguage)}
                  className="h-8 cursor-pointer border-2 border-border-strong bg-surface px-2 font-display text-[10px] tracking-[0.1em] text-foreground uppercase focus:border-primary focus:outline-none"
                >
                  {LANGUAGES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-[42px_minmax(0,1fr)] overflow-hidden border-2 border-border-strong bg-screen">
              <pre
                ref={gutterRef}
                aria-hidden="true"
                className="m-0 overflow-hidden bg-surface px-2 py-3 text-right font-mono text-[13px] leading-6 text-muted/70 select-none"
              >
                {gutter}
              </pre>
              <textarea
                ref={editorRef}
                value={code}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                wrap="off"
                aria-label={`Code editor, ${LANGUAGE_NAME[language]}`}
                onChange={(event) => updateCode(event.target.value)}
                onKeyDown={handleKeyDown}
                onScroll={() => {
                  if (gutterRef.current && editorRef.current) gutterRef.current.scrollTop = editorRef.current.scrollTop
                }}
                className="block min-h-[300px] w-full resize-y border-0 bg-screen px-3 py-3 font-mono text-[13px] leading-6 whitespace-pre text-chalk caret-primary outline-none focus:bg-surface/40"
                style={{ tabSize: 4 }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <PixelButton size="sm" onClick={runSample}>
                <Play className="size-3.5" aria-hidden="true" />
                Run sample
              </PixelButton>
              <PixelButton variant="accent" size="sm" onClick={submit}>
                <Check className="size-3.5" aria-hidden="true" />
                Submit to tests
              </PixelButton>
              <PixelButton variant="ghost" size="sm" onClick={resetDraft}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset draft
              </PixelButton>
              <span className="ml-auto font-display text-[9px] leading-relaxed tracking-[0.1em] text-muted uppercase">
                {status}
              </span>
            </div>

            <div className="mt-3 border-2 border-border bg-background/70 p-3">
              <SectionLabel>Output · demo feedback</SectionLabel>
              <pre
                aria-live="polite"
                className="mt-2 min-h-16 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-accent"
              >
                {output}
              </pre>
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionLabel>Assessment evidence</SectionLabel>
            <h2 className="mt-1.5 font-display text-base leading-relaxed text-foreground">Test suite</h2>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              Four visible checks. Submit records the result — edit the code and submit again to retry.
            </p>
            <ul className="mt-3 flex flex-col gap-2">
              {CODING_PROBLEM.tests.map((test, index) => {
                const state = checks ? (checks[index] ? 'pass' : 'fail') : 'ready'
                return (
                  <li
                    key={test.name}
                    className={cn(
                      'border-2 p-2.5',
                      state === 'pass' && 'border-accent bg-accent/10',
                      state === 'fail' && 'border-destructive bg-destructive/10',
                      state === 'ready' && 'border-border bg-background/60',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[9px] leading-relaxed tracking-[0.08em] text-foreground uppercase">
                        {String(index + 1).padStart(2, '0')} · {test.name}
                      </span>
                      {state === 'pass' && (
                        <Tag tone="accent">
                          <Check className="size-3" aria-hidden="true" />
                          Pass
                        </Tag>
                      )}
                      {state === 'fail' && (
                        <Tag tone="danger">
                          <X className="size-3" aria-hidden="true" />
                          Check
                        </Tag>
                      )}
                      {state === 'ready' && <Tag>Ready</Tag>}
                    </div>
                    <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-muted">{test.input}</p>
                  </li>
                )
              })}
            </ul>
            <p aria-live="polite" className="mt-3 border-t-2 border-dashed border-border pt-3 text-[12px] leading-relaxed text-muted">
              {summary}
            </p>
          </Panel>
        </div>

        <p className="mt-6 text-center font-display text-[8px] tracking-[0.16em] text-muted/80 uppercase">
          Practice IDE · Python &amp; JavaScript · structural checks, not real execution
        </p>
      </main>
    </div>
  )
}
