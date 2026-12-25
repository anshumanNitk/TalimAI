'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, Play } from 'lucide-react'
import { CODING_PROBLEM } from '@/lib/studio-data'
import { TRACKS, type TrackId } from '@/lib/academy-data'
import { Equalizer, PixelButton, pixelButtonClasses, SectionLabel, Tag } from '@/components/kit'
import { QuadraticPlot } from '@/components/quadratic-plot'
import { TrackIcon } from '@/components/home/track-icon'
import { handleTrackTabKeys } from '@/components/home/tab-keys'
import { KANNADA_BOARD, MATH_PREVIEW_GRAPHS } from '@/lib/home-data'
import { cn } from '@/lib/utils'

const TRACK_ORDER: TrackId[] = TRACKS.map((track) => track.id)

export function HomePotential() {
  const [track, setTrack] = useState<TrackId>('kannada')
  const active = TRACKS.find((item) => item.id === track) ?? TRACKS[0]

  return (
    <section id="inside" aria-labelledby="inside-title" className="scroll-mt-16 border-t-2 border-border bg-surface">
      <div className="mx-auto max-w-6xl px-5 py-16 md:px-8 md:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <SectionLabel>See the potential</SectionLabel>
            <h2
              id="inside-title"
              className="mt-3 text-balance font-display text-2xl leading-snug text-foreground md:text-4xl"
            >
              A board, a teacher, and <span className="text-primary">three subjects.</span>
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted md:text-right">
            Sage teaches live on the board — not a recorded video. Pick a subject and try the real thing.
          </p>
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-12 lg:gap-5">
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div role="tablist" aria-label="Academy subjects" aria-orientation="vertical" className="flex flex-col gap-3">
              {TRACKS.map((item) => {
                const selected = track === item.id
                return (
                  <button
                    key={item.id}
                    id={`inside-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="inside-panel"
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setTrack(item.id)}
                    onKeyDown={(event) =>
                      handleTrackTabKeys(event, TRACK_ORDER, track, setTrack, 'inside-tab', 'vertical')
                    }
                    className={cn(
                      'group flex w-full cursor-pointer items-start gap-3 border-2 p-4 text-left transition-[translate,box-shadow,border-color,background-color] duration-75 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
                      selected
                        ? 'border-primary bg-surface-2 pixel-shadow'
                        : 'border-border bg-background hover:border-border-strong hover:bg-surface-2/60',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-10 shrink-0 items-center justify-center border-2',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border-strong bg-surface text-muted group-hover:text-foreground',
                      )}
                    >
                      <TrackIcon id={item.id} className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-display text-[13px] tracking-wide text-foreground uppercase">
                          {item.name}
                        </span>
                        <span className="font-display text-[8px] tracking-[0.14em] text-muted uppercase">
                          {item.tag}
                        </span>
                      </span>
                      <span className="mt-1.5 block text-[13px] leading-relaxed text-muted">{item.desc}</span>
                    </span>
                    <ArrowRight
                      className={cn(
                        'mt-1 size-4 shrink-0 transition-[translate,opacity]',
                        selected
                          ? 'text-primary'
                          : '-translate-x-1 text-muted opacity-0 group-hover:translate-x-0 group-hover:opacity-100',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                )
              })}
            </div>

            <p className="flex items-start gap-2.5 border-2 border-dashed border-border px-4 py-3 text-[13px] leading-relaxed text-muted">
              <span className="mt-1.5 size-2 shrink-0 bg-accent" aria-hidden="true" />
              Every subject ends in the Gym World: a real situation you have to handle on your own.
            </p>
          </div>

          <div id="inside-panel" role="tabpanel" aria-labelledby={`inside-tab-${track}`} className="lg:col-span-7">
            <div className="flex h-full flex-col border-2 border-border-strong bg-background pixel-shadow-lg">
              <div className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5 md:px-5">
                <span className="flex items-center gap-2 font-display text-[9px] tracking-[0.16em] text-muted uppercase">
                  <span className="size-2 bg-accent" aria-hidden="true" />
                  Live preview · {active.name}
                </span>
                <Tag>{active.tag}</Tag>
              </div>

              <div key={track} className="flex flex-1 flex-col p-4 motion-safe:animate-rise md:p-5">
                {track === 'kannada' && <KannadaPreview />}
                {track === 'maths' && <MathsPreview />}
                {track === 'coding' && <CodingPreview />}
                {track === 'public_speaking' && <PublicSpeakingPreview />}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t-2 border-border pt-4">
                  <p className="text-[13px] leading-relaxed text-muted">
                    Sage shapes the path around one real goal you pick.
                  </p>
                  <Link
                    href={`/academy?track=${track}`}
                    className={pixelButtonClasses({ size: 'sm' })}
                  >
                    Enter with {active.name}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function KannadaPreview() {
  const board = KANNADA_BOARD
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative overflow-hidden border-2 border-border bg-screen p-4 md:p-5">
        <div className="scanlines pointer-events-none absolute inset-0 opacity-15" aria-hidden="true" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-[9px] tracking-[0.16em] text-muted uppercase">{board.kicker}</span>
            <span className="flex items-center gap-2 font-display text-[9px] tracking-[0.14em] text-primary uppercase">
              <Equalizer active bars={3} className="h-3.5" />
              Sage is speaking
            </span>
          </div>

          <p className="mt-5 font-kannada text-[30px] leading-snug font-semibold text-accent md:text-[40px]">
            {board.phrase}
          </p>
          <p className="mt-2 text-lg leading-relaxed text-chalk md:text-xl">{board.roman}</p>
          <p className="mt-1 text-sm leading-relaxed text-chalk/65">{board.english}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-border pt-4">
            <span className="mr-1 font-display text-[9px] tracking-[0.14em] text-muted uppercase">The rule</span>
            <span className="border border-border-strong bg-surface px-2 py-1 font-display text-[9px] tracking-[0.1em] text-foreground uppercase">
              {board.ruleA}
            </span>
            <span className="text-primary" aria-hidden="true">
              +
            </span>
            <span className="border border-primary bg-primary px-2 py-1 font-kannada text-base leading-none text-primary-foreground">
              {board.ruleB}
            </span>
            <span className="text-muted" aria-hidden="true">
              →
            </span>
            <span className="font-display text-[9px] tracking-[0.1em] text-chalk uppercase">
              {board.ruleResult}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 border-2 border-border bg-screen/60 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/scenes/darshini.png"
          alt=""
          className="pixelated h-16 w-24 shrink-0 border-2 border-border object-cover"
        />
        <div className="min-w-0">
          <p className="font-display text-[10px] leading-relaxed tracking-[0.1em] text-foreground uppercase">
            {board.nextTitle}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">{board.nextBody}</p>
        </div>
      </div>
    </div>
  )
}

function MathsPreview() {
  const [preset, setPreset] = useState(0)
  const graph = MATH_PREVIEW_GRAPHS[preset]

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-[9px] leading-relaxed tracking-[0.16em] text-muted uppercase">
          Module 01 · The shape of a quadratic
        </span>
        <span className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">{graph.note}</span>
      </div>

      <div role="group" aria-label="Choose an equation to plot" className="mt-3 flex flex-wrap gap-2">
        {MATH_PREVIEW_GRAPHS.map((item, index) => {
          const selected = preset === index
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={selected}
              onClick={() => setPreset(index)}
              className={cn(
                'h-9 cursor-pointer border-2 px-2.5 font-mono text-[12px] transition-colors',
                selected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-screen text-chalk/75 hover:border-primary hover:text-chalk',
              )}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      <div className="mt-4">
        <QuadraticPlot
          a={graph.a}
          b={graph.b}
          c={graph.c}
          extra={null}
          guess={null}
          picking={false}
          onPick={() => {}}
        />
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        This is the real plot from Sage&apos;s maths lesson. Switch the equation and watch the roots move — move
        your pointer over the grid and it reads the point back to you.
      </p>
    </div>
  )
}

function CodingPreview() {
  const [state, setState] = useState<'idle' | 'running' | 'done'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function runChecks() {
    if (timer.current) clearTimeout(timer.current)
    setState('running')
    timer.current = setTimeout(() => setState('done'), 900)
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-[9px] leading-relaxed tracking-[0.16em] text-muted uppercase">
          Problem {CODING_PROBLEM.number} · {CODING_PROBLEM.title}
        </span>
        <Tag>Python</Tag>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">{CODING_PROBLEM.brief}</p>

      <pre className="mt-3 overflow-x-auto border-2 border-border bg-screen p-3.5 font-mono text-[12.5px] leading-relaxed text-chalk md:text-[13px]">
        <code>{CODING_PROBLEM.starter.python}</code>
      </pre>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <PixelButton size="sm" onClick={runChecks} disabled={state === 'running'}>
          <Play className="size-3" aria-hidden="true" />
          {state === 'running' ? 'Running checks…' : state === 'done' ? 'Run again' : 'Run 4 checks'}
        </PixelButton>
        <span aria-live="polite" className="font-mono text-[12px] leading-relaxed text-muted">
          {state === 'idle'
            ? 'Output hidden — run it.'
            : state === 'running'
              ? 'Compiling…'
              : 'print → 11 · 4/4 checks passed'}
        </span>
      </div>

      {state === 'done' && (
        <ul className="mt-4 grid gap-1.5 border-t-2 border-dashed border-border pt-4 sm:grid-cols-2">
          {CODING_PROBLEM.tests.map((test) => (
            <li key={test.name} className="flex items-start gap-2 font-mono text-[12px] leading-relaxed text-chalk/80">
              <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>
                <span className="text-accent">{test.name}</span> · {test.input}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-[13px] leading-relaxed text-muted">
        A real problem from the coding studio: write it, run it, and pass every check before Sage moves on.
      </p>
    </div>
  )
}

function PublicSpeakingPreview() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="relative overflow-hidden border-2 border-border bg-screen p-4 md:p-5">
        <div className="scanlines pointer-events-none absolute inset-0 opacity-15" aria-hidden="true" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-[9px] tracking-[0.16em] text-muted uppercase">
              Module 01 · Opening strong
            </span>
            <span className="flex items-center gap-2 font-display text-[9px] tracking-[0.14em] text-primary uppercase">
              <Equalizer active bars={3} className="h-3.5" />
              Sage is listening
            </span>
          </div>

          <p className="mt-5 text-lg leading-relaxed text-chalk md:text-xl">
            &ldquo;Last month our team lost 20 hours to one repetitive task. Here is how we got them back.&rdquo;
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-border pt-4">
            <span className="mr-1 font-display text-[9px] tracking-[0.14em] text-muted uppercase">The rule</span>
            <span className="border border-border-strong bg-surface px-2 py-1 font-display text-[9px] tracking-[0.1em] text-foreground uppercase">
              Point
            </span>
            <span className="text-primary" aria-hidden="true">
              +
            </span>
            <span className="border border-primary bg-primary px-2 py-1 font-display text-[9px] tracking-[0.1em] text-primary-foreground uppercase">
              Evidence
            </span>
            <span className="text-muted" aria-hidden="true">
              →
            </span>
            <span className="font-display text-[9px] tracking-[0.1em] text-chalk uppercase">
              a reason to listen
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 border-2 border-border bg-screen/60 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/scenes/onboarding.png"
          alt=""
          className="pixelated h-16 w-24 shrink-0 border-2 border-border object-cover"
        />
        <div className="min-w-0">
          <p className="font-display text-[10px] leading-relaxed tracking-[0.1em] text-foreground uppercase">
            Then: The Boardroom
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Sage drops you into a real meeting to give a two-minute update and handle questions.
          </p>
        </div>
      </div>
    </div>
  )
}
