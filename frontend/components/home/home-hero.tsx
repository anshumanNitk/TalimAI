'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { Equalizer, pixelButtonClasses, Tag } from '@/components/kit'
import { HERO_SCRIPT, LOOP_STEPS } from '@/lib/home-data'
import { useTypewriter } from '@/lib/use-typewriter'
import { cn } from '@/lib/utils'

const MOTES = [
  { left: '9%', top: '24%', delay: '0s', size: 'size-1' },
  { left: '24%', top: '16%', delay: '1.4s', size: 'size-1.5' },
  { left: '42%', top: '30%', delay: '0.6s', size: 'size-1' },
  { left: '63%', top: '18%', delay: '2.1s', size: 'size-1.5' },
  { left: '84%', top: '38%', delay: '0.9s', size: 'size-1' },
  { left: '72%', top: '52%', delay: '1.8s', size: 'size-1' },
]

export function HomeHero() {
  const [lineIndex, setLineIndex] = useState(0)
  const line = HERO_SCRIPT[lineIndex]
  const { shown, done, finish } = useTypewriter(line, 16, lineIndex)

  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setLineIndex((i) => (i + 1) % HERO_SCRIPT.length), 4800)
    return () => clearTimeout(timer)
  }, [done, lineIndex])

  function advance() {
    if (!done) {
      finish()
      return
    }
    setLineIndex((i) => (i + 1) % HERO_SCRIPT.length)
  }

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b-2 border-border bg-background">
      {/* dusk academy hall */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/onboarding.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-105 object-cover opacity-75 motion-safe:animate-[scene-breathe_28s_ease-in-out_infinite] motion-reduce:animate-none"
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-background/90 via-background/50 to-background"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/75 to-background/10 md:via-background/55"
        aria-hidden="true"
      />
      <div className="scanlines pointer-events-none absolute inset-0 -z-10 opacity-20" aria-hidden="true" />

      {/* drifting lantern motes */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {MOTES.map((mote, i) => (
          <span
            key={i}
            className={cn('absolute animate-float bg-primary/70', mote.size)}
            style={{
              left: mote.left,
              top: mote.top,
              animationDelay: mote.delay,
              animationDuration: `${3.6 + i * 0.5}s`,
            }}
          />
        ))}
      </div>

      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 pt-8 pb-10 md:px-8 lg:grid-cols-12 lg:gap-6 lg:pt-8 lg:pb-12">
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="primary">Kannada · Maths · Coding</Tag>
            <Tag>With Sage</Tag>
          </div>

          <h1
            id="hero-title"
            className="mt-5 text-balance font-display text-[34px] leading-[1.14] text-foreground sm:text-5xl lg:text-[60px] lg:leading-[1.08]"
          >
            Learn it <span className="text-primary">tonight.</span>
            <br />
            Use it tomorrow.
          </h1>

          <p className="mt-5 max-w-xl text-pretty text-[15px] leading-relaxed text-foreground/85 md:text-[17px]">
            Sage teaches one small skill live on the board, tests you in two minutes, then drops you into real
            life to prove it. Kannada, Maths or Coding — pick one and start.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/academy" className={pixelButtonClasses({ size: 'lg', className: 'w-full sm:w-auto' })}>
              Enter the Academy
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <a
              href="#taster"
              className={pixelButtonClasses({ variant: 'ghost', size: 'lg', className: 'w-full sm:w-auto' })}
            >
              Try one question
              <ChevronDown className="size-4" aria-hidden="true" />
            </a>
          </div>

          <p className="mt-4 font-display text-[9px] leading-relaxed tracking-[0.16em] text-muted uppercase">
            No signup · No video to sit through · First lesson in 3 minutes
          </p>
        </div>

        <div className="lg:col-span-5">
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            {/* Sage, standing on the dialogue box */}
            <div className="pointer-events-none relative z-0 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/sage.webp"
                alt="Sage, the academy's pixel-art teacher, smiling with arms folded"
                width={322}
                height={604}
                className="h-44 w-auto max-w-none drop-shadow-[0_10px_0_rgba(5,4,10,0.35)] motion-safe:animate-[sage-bob_3.4s_ease-in-out_infinite] motion-reduce:animate-none sm:h-56 md:h-64"
                style={{ marginBottom: '-2px' }}
              />
            </div>

            {/* dialogue box */}
            <div className="relative z-10 border-2 border-primary bg-surface/95 pixel-shadow-lg backdrop-blur-sm">
              <button
                type="button"
                onClick={advance}
                aria-label={`Sage says: ${line}. Activate for the next line.`}
                className="block w-full cursor-pointer text-left"
              >
                <span className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="bg-primary px-2 py-1 font-display text-[10px] leading-none tracking-[0.16em] text-primary-foreground uppercase">
                      Sage
                    </span>
                    <Equalizer active bars={3} className="h-3.5" />
                  </span>
                  <span className="flex gap-1" aria-hidden="true">
                    {HERO_SCRIPT.map((_, i) => (
                      <span
                        key={i}
                        className={cn(
                          'h-2.5 w-4 border',
                          i === lineIndex
                            ? 'border-primary bg-primary'
                            : i < lineIndex
                              ? 'border-accent bg-accent'
                              : 'border-border-strong bg-surface-2/70',
                        )}
                      />
                    ))}
                  </span>
                </span>
                <span className="block p-4 md:p-5" aria-hidden="true">
                  <span className="block min-h-[6.5rem] font-mono text-[15px] leading-relaxed text-foreground md:text-[16px]">
                    {shown}
                    {!done && (
                      <span className="ml-0.5 inline-block h-[1.05em] w-[0.55em] translate-y-[0.16em] animate-blink bg-primary" />
                    )}
                  </span>
                </span>
              </button>
            </div>

            <p className="mt-3 text-center font-display text-[8px] tracking-[0.16em] text-muted/80 uppercase">
              Tap Sage&apos;s box to move to the next line
            </p>
          </div>
        </div>
      </div>

      {/* how it works: three real steps */}
      <div className="relative border-t-2 border-border bg-background/80 backdrop-blur-sm">
        <ol className="mx-auto grid max-w-6xl grid-cols-1 px-5 md:grid-cols-3 md:px-8">
          {LOOP_STEPS.map((step, i) => (
            <li
              key={step.number}
              className={cn(
                'flex items-start gap-3 py-4',
                i > 0 && 'border-t-2 border-border md:border-t-0 md:border-l-2 md:px-5',
                i === 0 && 'md:pl-0',
                i === LOOP_STEPS.length - 1 && 'md:pr-0',
              )}
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center border-2 border-primary bg-primary font-display text-[10px] text-primary-foreground pixel-shadow-sm"
                aria-hidden="true"
              >
                {step.number}
              </span>
              <div className="min-w-0">
                <p className="font-display text-[10px] leading-relaxed tracking-[0.12em] text-foreground uppercase">
                  {step.title}
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
