'use client'

import { useState, type ReactNode } from 'react'
import { Check, Play, RotateCcw } from 'lucide-react'
import { MATH_SOLUTION, type LessonTool } from '@/lib/subject-lessons'
import type { CodingLanguage } from '@/lib/studio-data'
import { PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { QuadraticPlot, formatNumber, formatQuadratic } from '@/components/quadratic-plot'
import { cn } from '@/lib/utils'

type Coefficient = 'a' | 'b' | 'c'

const SLIDERS: { key: Coefficient; hint: string; min: number; max: number }[] = [
  { key: 'a', hint: 'opens', min: -3, max: 3 },
  { key: 'b', hint: 'slide', min: -10, max: 10 },
  { key: 'c', hint: 'height', min: -10, max: 10 },
]

const LANGUAGE_FILE: Record<CodingLanguage, string> = { python: 'main.py', javascript: 'main.js' }

function ToolFrame({
  tag,
  name,
  children,
}: {
  tag: string
  name: string
  children: ReactNode
}) {
  return (
    <section className="animate-rise border-2 border-border-strong bg-screen pixel-shadow" aria-label={`${tag}: ${name}`}>
      <div className="flex items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 py-2.5">
        <Tag tone="primary">{tag}</Tag>
        <span className="flex items-center gap-1.5 font-display text-[9px] tracking-[0.14em] text-accent uppercase">
          <span className="size-1.5 animate-blink bg-accent" aria-hidden="true" />
          <span className="truncate">{name}</span>
        </span>
      </div>
      <div className="p-3">{children}</div>
    </section>
  )
}

function Caption({ text }: { text?: string }) {
  if (!text) return null
  return (
    <div className="mt-3 flex items-start gap-2 border-t-2 border-dashed border-border pt-2.5">
      <SageFace size="sm" className="size-6" />
      <p className="text-[12px] leading-relaxed text-muted">{text}</p>
    </div>
  )
}

function rootsOf(a: number, b: number, c: number): string[] {
  if (a === 0) return b === 0 ? [] : [formatNumber(-c / b)]
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return []
  const root = Math.sqrt(discriminant)
  return Array.from(new Set([(-b - root) / (2 * a), (-b + root) / (2 * a)]))
    .sort((left, right) => left - right)
    .map(formatNumber)
}

function GraphTool({ tool }: { tool: Extract<LessonTool, { kind: 'graph' }> }) {
  const [coeffs, setCoeffs] = useState<Record<Coefficient, number>>({ a: tool.a, b: tool.b, c: tool.c })
  const { a, b, c } = coeffs
  const roots = rootsOf(a, b, c)
  const properties = [
    { label: 'opens', value: a > 0 ? 'upward' : a < 0 ? 'downward' : 'flat' },
    { label: 'y-intercept', value: `(0, ${formatNumber(c)})` },
    {
      label: 'turning point',
      value: a !== 0 ? `(${formatNumber(-b / (2 * a))}, ${formatNumber(c - (b * b) / (4 * a))})` : '—',
    },
    { label: 'roots', value: roots.length === 0 ? 'none' : roots.join(', ') },
  ]

  return (
    <ToolFrame tag="Tool · Graph" name={tool.editable ? 'Shape it live' : 'The curve'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">Equation</p>
          <p className="mt-1.5 font-display text-lg leading-relaxed text-primary">{formatQuadratic(a, b, c)}</p>
        </div>
        {tool.editable && (
          <PixelButton
            variant="ghost"
            size="sm"
            onClick={() => setCoeffs({ a: tool.a, b: tool.b, c: tool.c })}
            aria-label="Reset the graph"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset
          </PixelButton>
        )}
      </div>

      <div className="mt-3">
        <QuadraticPlot a={a} b={b} c={c} extra={null} guess={null} picking={false} onPick={() => {}} />
      </div>

      {tool.editable && (
        <div className="mt-2.5 flex flex-col gap-1.5">
          {SLIDERS.map((item) => (
            <label key={item.key} className="block border-2 border-border bg-background/60 px-2.5 py-1.5">
              <span className="flex items-center justify-between gap-2">
                <span className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                  {item.key} · {item.hint}
                </span>
                <output className="font-display text-[10px] text-chalk">{formatNumber(coeffs[item.key])}</output>
              </span>
              <input
                type="range"
                min={item.min}
                max={item.max}
                step={0.5}
                value={coeffs[item.key]}
                aria-label={`${item.key}, ${item.hint}`}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setCoeffs((prev) => ({ ...prev, [item.key]: value }))
                }}
                className="mt-1 w-full cursor-pointer accent-primary"
              />
            </label>
          ))}
        </div>
      )}

      <dl className="mt-2.5 grid grid-cols-2 gap-1.5">
        {properties.map((property) => (
          <div key={property.label} className="border-2 border-border bg-background/60 px-2.5 py-1.5">
            <dt className="font-display text-[8px] tracking-[0.12em] text-muted uppercase">{property.label}</dt>
            <dd className="mt-1 font-mono text-[12px] leading-relaxed text-chalk">{property.value}</dd>
          </div>
        ))}
      </dl>

      <Caption text={tool.caption} />
    </ToolFrame>
  )
}

function SolveTool({ revealed, caption }: { revealed: number; caption?: string }) {
  return (
    <ToolFrame tag="Tool · Equations" name="Step by step">
      <SectionLabel>The system</SectionLabel>
      <div className="mt-2 flex flex-col gap-1 border-2 border-border bg-background/60 px-3 py-2.5 font-display text-[15px] leading-relaxed text-chalk">
        <p>2x + y = 4</p>
        <p>x − y = 1</p>
      </div>

      <ol className="mt-3 flex flex-col gap-2">
        {MATH_SOLUTION.map((step, index) => {
          const shown = index < revealed
          return (
            <li
              key={step.move}
              className={cn(
                'border-2 p-2.5 transition-colors',
                shown ? 'border-accent bg-accent/10' : 'border-dashed border-border bg-background/40',
              )}
            >
              <div className="flex items-start gap-2">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center border-2 font-display text-[9px]',
                    shown ? 'border-accent text-accent' : 'border-border bg-surface text-muted',
                  )}
                  aria-hidden="true"
                >
                  {shown ? <Check className="size-3" /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  {shown ? (
                    <>
                      <p className="text-[12px] leading-relaxed text-chalk">{step.move}</p>
                      <p className="mt-1 font-display text-[13px] leading-relaxed text-accent">{step.result}</p>
                    </>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-muted">Step {index + 1} · waiting for Sage</p>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>

      {revealed >= MATH_SOLUTION.length && (
        <p className="mt-3 border-2 border-primary bg-primary/10 px-3 py-2 font-display text-[12px] leading-relaxed text-primary">
          x = 5/3 and y = 2/3
        </p>
      )}

      <Caption text={caption} />
    </ToolFrame>
  )
}

const TOKEN_SOURCE =
  /(#.*$|\/\/.*$|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b|\b(?:def|return|for|in|if|elif|else|while|print|function|const|let|var|of|true|false|True|False|None)\b)/

function highlightLine(line: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = new RegExp(TOKEN_SOURCE.source, 'g')
  let cursor = 0
  let key = 0
  let match = pattern.exec(line)
  while (match !== null) {
    if (match.index > cursor) parts.push(line.slice(cursor, match.index))
    const token = match[0]
    const className =
      token.startsWith('#') || token.startsWith('//')
        ? 'text-muted'
        : token.startsWith('"') || token.startsWith("'") || /^\d/.test(token)
          ? 'text-accent'
          : 'text-primary'
    parts.push(
      <span key={key} className={className}>
        {token}
      </span>,
    )
    key += 1
    cursor = pattern.lastIndex
    match = pattern.exec(line)
  }
  if (cursor < line.length) parts.push(line.slice(cursor))
  return parts
}

function CodeTool({ tool }: { tool: Extract<LessonTool, { kind: 'code' }> }) {
  const [showOutput, setShowOutput] = useState(Boolean(tool.outputVisible))
  const lines = tool.code.split('\n')

  return (
    <ToolFrame tag="Tool · Code" name={LANGUAGE_FILE[tool.language]}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-display text-[9px] tracking-[0.14em] text-muted uppercase">
          <span className="size-2 bg-accent" aria-hidden="true" />
          {tool.language === 'python' ? 'Python' : 'JavaScript'}
        </span>
        {tool.output && (
          <PixelButton
            size="sm"
            variant={showOutput ? 'ghost' : 'primary'}
            onClick={() => setShowOutput((value) => !value)}
          >
            <Play className="size-3" aria-hidden="true" />
            {showOutput ? 'Hide output' : 'Run sample'}
          </PixelButton>
        )}
      </div>

      <div className="mt-2.5 overflow-x-auto border-2 border-border-strong bg-screen">
        <div className="min-w-max py-2 font-mono text-[12px] leading-6">
          {lines.map((line, index) => {
            const active = tool.focus?.includes(index) ?? false
            return (
              <div key={index} className={cn('flex px-2', active && 'bg-primary/10')}>
                <span
                  className={cn('w-6 shrink-0 pr-2 text-right text-muted/60 select-none', active && 'text-primary')}
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <code className={cn('pr-3 whitespace-pre text-chalk/85', active && 'text-foreground')}>
                  {line ? highlightLine(line) : ' '}
                </code>
              </div>
            )
          })}
        </div>
      </div>

      {tool.output && showOutput && (
        <div className="mt-2.5 border-2 border-border bg-background/70 px-3 py-2">
          <p className="font-display text-[8px] tracking-[0.14em] text-muted uppercase">Output</p>
          <pre className="mt-1 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-accent">
            {tool.output}
          </pre>
        </div>
      )}

      <Caption text={tool.caption} />
    </ToolFrame>
  )
}

function TraceTool({ tool }: { tool: Extract<LessonTool, { kind: 'trace' }> }) {
  const lastColumn = tool.columns.length - 1
  return (
    <ToolFrame tag="Tool · Trace" name="Watch the variable">
      <div className="overflow-x-auto border-2 border-border-strong bg-screen">
        <table className="w-full border-collapse font-mono text-[12px]">
          <thead>
            <tr className="border-b-2 border-border bg-surface">
              {tool.columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="px-3 py-2 text-left font-display text-[8px] tracking-[0.12em] text-muted uppercase"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tool.rows.map((row, rowIndex) => {
              const changed = rowIndex > 0 && row[lastColumn] !== tool.rows[rowIndex - 1][lastColumn]
              return (
                <tr
                  key={rowIndex}
                  className={cn('border-b border-border last:border-0', changed && 'bg-accent/10')}
                >
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className={cn(
                        'px-3 py-1.5 whitespace-nowrap',
                        cellIndex === lastColumn ? 'text-primary' : 'text-chalk/85',
                      )}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Caption text={tool.caption} />
    </ToolFrame>
  )
}

export function LessonToolPanel({ tool }: { tool: LessonTool }) {
  if (tool.kind === 'graph') return <GraphTool tool={tool} />
  if (tool.kind === 'solve') return <SolveTool revealed={tool.revealed} caption={tool.caption} />
  if (tool.kind === 'code') return <CodeTool tool={tool} />
  return <TraceTool tool={tool} />
}
