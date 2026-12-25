import Link from 'next/link'
import { ArrowRight, Check, Flame, Map as MapIcon, Play, Zap } from 'lucide-react'
import { Avatar, pixelButtonClasses, SageFace, SectionLabel, SegmentedBar, Tag } from '@/components/kit'
import { DASHBOARD_PREVIEW as preview } from '@/lib/home-data'

export function HomeFinale() {
  return (
    <section
      aria-labelledby="finale-title"
      className="relative isolate overflow-hidden border-t-2 border-border bg-background"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/auto-stand.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-40 motion-safe:animate-[scene-breathe_34s_ease-in-out_infinite] motion-reduce:animate-none"
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/90 to-background/45"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-background/90 via-background/15 to-background/80"
        aria-hidden="true"
      />
      <div className="scanlines pointer-events-none absolute inset-0 -z-10 opacity-15" aria-hidden="true" />

      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:px-8 md:py-24 lg:grid-cols-12 lg:gap-6">
        <div className="lg:col-span-6">
          <SectionLabel>Your move</SectionLabel>
          <h2
            id="finale-title"
            className="mt-3 text-balance font-display text-2xl leading-snug text-foreground md:text-4xl"
          >
            Your first lesson is <span className="text-primary">three minutes away.</span>
          </h2>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted md:text-base">
            Pick a track, tell Sage your goal, and she shapes the path around it. You walk into your first live
            lesson with a name, an avatar and a reason.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/academy" className={pixelButtonClasses({ size: 'lg', className: 'w-full sm:w-auto' })}>
              Start with Sage
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <a
              href="#inside"
              className={pixelButtonClasses({ variant: 'ghost', size: 'lg', className: 'w-full sm:w-auto' })}
            >
              Pick a subject first
            </a>
          </div>

          <ul className="mt-6 flex flex-col gap-2 text-[13px] leading-relaxed text-muted">
            <li className="flex items-center gap-2">
              <Check className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
              No signup. No card. Sage starts talking straight away.
            </li>
            <li className="flex items-center gap-2">
              <Check className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
              Kannada, Maths and Coding all live in the same academy.
            </li>
          </ul>
        </div>

        <div className="lg:col-span-6">
          <div className="mx-auto w-full max-w-md border-2 border-border-strong bg-surface pixel-shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5">
              <span className="font-display text-[9px] tracking-[0.16em] text-muted uppercase">
                Inside your academy
              </span>
              <Tag>Dashboard peek</Tag>
            </div>

            <div className="p-4 md:p-5">
              <div className="flex items-center gap-3">
                <Avatar
                  src={preview.avatar}
                  alt={`${preview.name}'s pixel avatar`}
                  size="lg"
                  className="size-12"
                />
                <div className="min-w-0">
                  <p className="font-display text-[12px] tracking-wide text-foreground uppercase">{preview.name}</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">
                    {preview.track} · {preview.cleared}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-2 border-primary bg-surface-2 p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <SageFace size="sm" />
                  <div className="min-w-0">
                    <p className="font-display text-[8px] tracking-[0.14em] text-muted uppercase">
                      {preview.nextKicker}
                    </p>
                    <p className="mt-1.5 font-display text-[10px] leading-relaxed tracking-[0.08em] text-foreground uppercase">
                      {preview.nextLesson}
                    </p>
                  </div>
                </div>
                <span
                  className="flex size-8 shrink-0 items-center justify-center border-2 border-primary bg-primary text-primary-foreground"
                  aria-hidden="true"
                >
                  <Play className="size-3.5" />
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2.5">
                <HudStat
                  icon={<Zap className="size-3.5 text-primary" aria-hidden="true" />}
                  label="XP"
                  value={String(preview.xp)}
                />
                <HudStat
                  icon={<Flame className="size-3.5 text-destructive" aria-hidden="true" />}
                  label="Streak"
                  value={preview.streak}
                />
                <HudStat
                  icon={<MapIcon className="size-3.5 text-accent" aria-hidden="true" />}
                  label="Gyms"
                  value={preview.gyms}
                />
              </div>

              <div className="mt-4 border-t-2 border-dashed border-border pt-4">
                <div className="flex items-center justify-between gap-2 font-display text-[8px] tracking-[0.14em] text-muted uppercase">
                  <span>Path progress</span>
                  <span>3 / 6 cleared</span>
                </div>
                <SegmentedBar value={preview.progress} segments={6} className="mt-2.5" />
              </div>
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-md text-center font-display text-[8px] leading-relaxed tracking-[0.14em] text-muted/80 uppercase">
            A peek at the dashboard — yours starts empty and fills fast
          </p>
        </div>
      </div>
    </section>
  )
}

function HudStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="border-2 border-border bg-background/70 p-2.5">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="font-display text-[12px] text-foreground">{value}</span>
      </div>
      <span className="mt-1.5 block font-display text-[8px] tracking-[0.12em] text-muted uppercase">{label}</span>
    </div>
  )
}
