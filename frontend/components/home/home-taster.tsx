'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, X, Zap } from 'lucide-react'
import { Equalizer, pixelButtonClasses, SageFace, SectionLabel, Tag } from '@/components/kit'
import { TrackIcon } from '@/components/home/track-icon'
import { handleTrackTabKeys } from '@/components/home/tab-keys'
import { TASTER, TASTER_ORDER } from '@/lib/home-data'
import type { TrackId } from '@/lib/academy-data'
import { cn } from '@/lib/utils'

export function HomeTaster() {
  const [track, setTrack] = useState<TrackId>('kannada')
  const [picks, setPicks] = useState<Record<TrackId, number | null>>({
    kannada: null,
    maths: null,
    coding: null,
    public_speaking: null,
  })

  const question = TASTER[track]
  const picked = picks[track]
  const solved = picked === question.answer

  function choose(index: number) {
    if (solved) return
    setPicks((prev) => ({ ...prev, [track]: index }))
  }

  return (
    <section id="taster" aria-labelledby="taster-title" className="scroll-mt-16 border-t-2 border-border bg-background bg-dither">
      <div className="mx-auto max-w-6xl px-5 py-16 md:px-8 md:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <SectionLabel>Proof in 10 seconds</SectionLabel>
            <h2
              id="taster-title"
              className="mt-3 text-balance font-display text-2xl leading-snug text-foreground md:text-4xl"
            >
              Try one question. <span className="text-primary">Watch Sage react.</span>
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted md:text-right">
            No signup. Tap the answer you think is right — Sage replies the way she will inside the academy.
          </p>
        </div>

        <div role="tablist" aria-label="Choose a subject to try" className="mt-8 flex flex-wrap gap-2">
          {TASTER_ORDER.map((id) => {
            const selected = track === id
            return (
              <button
                key={id}
                id={`taster-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="taster-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setTrack(id)}
                onKeyDown={(event) => handleTrackTabKeys(event, TASTER_ORDER, track, setTrack, 'taster-tab')}
                className={cn(
                  'inline-flex h-11 cursor-pointer items-center gap-2 border-2 px-3.5 font-display text-[10px] tracking-wide uppercase transition-[translate,box-shadow,border-color,background-color,color] duration-75 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground pixel-shadow-sm'
                    : 'border-border-strong bg-surface text-muted hover:border-primary hover:text-foreground',
                )}
              >
                <TrackIcon id={id} className="size-4" />
                {TASTER[id].label}
              </button>
            )
          })}
        </div>

        <div
          id="taster-panel"
          role="tabpanel"
          aria-labelledby={`taster-tab-${track}`}
          className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]"
        >
          {/* chalkboard */}
          <div className="border-2 border-border-strong bg-screen pixel-shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5 md:px-5">
              <span className="font-display text-[9px] leading-relaxed tracking-[0.14em] text-muted uppercase">
                {question.kicker}
              </span>
              <span className="flex shrink-0 items-center gap-1.5 font-display text-[9px] tracking-[0.12em] text-primary uppercase">
                <Zap className="size-3" aria-hidden="true" />+{question.xp} XP
              </span>
            </div>

            <div className="relative overflow-hidden p-4 md:p-6">
              <div className="scanlines pointer-events-none absolute inset-0 opacity-15" aria-hidden="true" />
              <div className="relative">
                <h3 className="text-balance font-display text-base leading-relaxed text-chalk md:text-xl">
                  {question.prompt}
                </h3>
                {question.helper && (
                  <p className="mt-2 text-[13px] leading-relaxed text-chalk/65">{question.helper}</p>
                )}
                {question.code && (
                  <pre className="mt-4 overflow-x-auto border border-border bg-background/80 p-3.5 font-mono text-[12.5px] leading-relaxed text-chalk md:text-[13.5px]">
                    <code>{question.code}</code>
                  </pre>
                )}

                <div role="group" aria-label="Answer choices" className="mt-5 flex flex-col gap-2">
                  {question.options.map((option, index) => {
                    const isPicked = picked === index
                    const isAnswer = index === question.answer
                    const showCorrect = solved && isAnswer
                    const showWrong = isPicked && !solved
                    return (
                      <button
                        key={`${track}-${index}`}
                        type="button"
                        disabled={solved}
                        aria-pressed={isPicked}
                        onClick={() => choose(index)}
                        className={cn(
                          'group flex w-full items-center gap-3 border-2 px-3 py-3 text-left transition-[translate,border-color,background-color] duration-100',
                          solved ? 'cursor-default' : 'cursor-pointer hover:translate-x-1 hover:border-primary hover:bg-surface-2',
                          showCorrect
                            ? 'border-accent bg-accent/15'
                            : showWrong
                              ? 'border-destructive bg-destructive/10'
                              : solved
                                ? 'border-border bg-background/50 opacity-50'
                                : 'border-border bg-surface/80',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-7 shrink-0 items-center justify-center border-2 font-display text-[10px]',
                            showCorrect
                              ? 'border-accent text-accent'
                              : showWrong
                                ? 'border-destructive text-destructive'
                                : 'border-border-strong text-muted',
                            !solved && 'group-hover:border-primary group-hover:text-primary',
                          )}
                          aria-hidden="true"
                        >
                          {showCorrect ? (
                            <Check className="size-3.5" />
                          ) : showWrong ? (
                            <X className="size-3.5" />
                          ) : (
                            String.fromCharCode(65 + index)
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          {option.script ? (
                            <>
                              <span className="block font-kannada text-lg leading-snug text-chalk md:text-xl">
                                {option.text}
                              </span>
                              {option.sub && (
                                <span className="mt-0.5 block text-[13px] leading-relaxed text-chalk/60">
                                  {option.sub}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="block text-[14px] leading-relaxed text-chalk md:text-[15px]">
                              {option.text}
                            </span>
                          )}
                        </span>
                        {showWrong && (
                          <span className="shrink-0 font-display text-[8px] tracking-[0.12em] text-destructive uppercase">
                            Try again
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Sage reacts */}
          <aside className="flex flex-col border-2 border-border-strong bg-surface pixel-shadow">
            <div className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <SageFace size="sm" />
                <div>
                  <span className="block font-display text-[8px] leading-none tracking-[0.16em] text-muted uppercase">
                    Sage · {question.label}
                  </span>
                  <span className="mt-1.5 block font-display text-[10px] leading-none tracking-[0.1em] text-foreground uppercase">
                    {solved ? question.successTitle : picked === null ? 'Your turn' : 'Not quite'}
                  </span>
                </div>
              </div>
              {solved ? (
                <Tag tone="accent">
                  <Check className="size-3" aria-hidden="true" />+{question.xp} XP
                </Tag>
              ) : (
                <Equalizer active={picked !== null} bars={3} className="h-3.5" />
              )}
            </div>

            <div className="flex flex-1 flex-col p-4 md:p-5">
              <p aria-live="polite" className="text-[15px] leading-relaxed text-foreground">
                {picked === null
                  ? 'Go on — tap the answer you would pick. I will tell you exactly why it works.'
                  : solved
                    ? question.correct
                    : question.nudge}
              </p>

              <div className="mt-auto pt-5">
                {solved ? (
                  <div className="animate-rise">
                    <p className="font-display text-[9px] leading-relaxed tracking-[0.14em] text-accent uppercase">
                      One tap, one answer. Inside, I take you through the rest on the board.
                    </p>
                    <Link
                      href={`/academy?track=${question.track}`}
                      className={pixelButtonClasses({ size: 'md', className: 'mt-3 w-full' })}
                    >
                      Continue with {question.label}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                    <p className="mt-2.5 text-center font-display text-[8px] tracking-[0.14em] text-muted/80 uppercase">
                      Next: pick your name and avatar
                    </p>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 border-t-2 border-dashed border-border pt-4">
                    <Zap className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <p className="text-[13px] leading-relaxed text-muted">
                      {picked === null
                        ? 'Wrong answers cost nothing. Sage tells you why, then you try again.'
                        : 'Pick another line. Sage keeps nudging until you land on it.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
