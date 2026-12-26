'use client'

import { ArrowLeftRight, ArrowRight, Check, Flame, Lock, Map as MapIcon, Play, RotateCcw, Zap } from 'lucide-react'
import {
  ACTIVE_MODULE_ID,
  GYMS,
  MODULES,
  type Profile,
} from '@/lib/academy-data'
import { Avatar, Logo, Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { cn } from '@/lib/utils'

interface CurriculumProps {
  profile: Profile
  doneModules: string[]
  xp: number
  clearedGyms: string[]
  onStartLesson: () => void
  onOpenGymWorld: () => void
  onChangeTrack: () => void
  onGeneratePlan?: () => void
  planBusy?: boolean
  backendModules?: { id: string; name: string; description: string; order: number }[]
}

export function Curriculum({
  profile,
  doneModules,
  xp,
  clearedGyms,
  onStartLesson,
  onOpenGymWorld,
  onChangeTrack,
  onGeneratePlan,
  planBusy = false,
  backendModules = [],
}: CurriculumProps) {
  const active = MODULES.find((m) => !doneModules.includes(m.id))
  const lessonReady = active?.id === ACTIVE_MODULE_ID
  const openGyms = GYMS.filter((g) => g.requires.every((r) => clearedGyms.includes(r))).length

  return (
    <div className="min-h-dvh bg-background bg-dither">
      <header className="border-b-2 border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Logo />
          <Tag className="hidden md:inline-flex">Kannada · Real life</Tag>
          <div className="flex items-center gap-2.5">
            {onGeneratePlan && (
              <PixelButton
                variant="ghost"
                size="sm"
                onClick={onGeneratePlan}
                disabled={planBusy}
                aria-label="Generate learning plan"
              >
                <Zap className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{planBusy ? 'Planning…' : 'Generate plan'}</span>
              </PixelButton>
            )}
            <PixelButton variant="ghost" size="sm" onClick={onChangeTrack} aria-label="Change track">
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Tracks</span>
            </PixelButton>
            <PixelButton variant="ghost" size="sm" onClick={onOpenGymWorld}>
              <MapIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Gym World</span>
              <span className="sm:hidden">Gyms</span>
            </PixelButton>
            <div className="flex items-center gap-2 border-2 border-border bg-background py-1 pr-3 pl-1">
              <Avatar src={profile.avatar} alt={`${profile.name}'s avatar`} size="sm" className="size-7 border-0" />
              <span className="hidden text-xs text-foreground sm:block">{profile.name}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 py-8 md:px-8 md:py-10">
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-6">
          <section className="min-w-0 flex-1" aria-labelledby="path-title">
            <SectionLabel>Your path</SectionLabel>
            <h1 id="path-title" className="mt-2 text-balance font-display text-2xl leading-snug text-foreground md:text-3xl">
              Kannada for real life
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              6 modules. Sage teaches each one live on the board, then you prove it in a timed test and in the Gyms.
            </p>

            <div className="mt-7 flex items-center justify-between">
              <SectionLabel>Curriculum</SectionLabel>
              <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                {doneModules.length} of {backendModules.length || MODULES.length} cleared
              </span>
            </div>

            <ol className="mt-3">
              {(backendModules.length
                ? backendModules.map((m, i) => ({
                    id: m.id,
                    number: String(i + 1).padStart(2, '0'),
                    title: m.name,
                    summary: m.description,
                    lessons: 1,
                    minutes: 5,
                  }))
                : MODULES
              ).map((m, i, list) => {
                const done = doneModules.includes(m.id)
                const current = !done && active?.id === m.id
                return (
                  <li key={m.id}>
                    <div
                      className={cn(
                        'flex items-start gap-4 border-2 p-4 transition-colors',
                        current && 'border-primary bg-surface-2 pixel-shadow',
                        done && 'border-border bg-surface',
                        !done && !current && 'border-border bg-surface opacity-60',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-12 shrink-0 items-center justify-center border-2 font-display text-sm',
                          current && 'border-primary bg-primary text-primary-foreground',
                          done && 'border-accent text-accent',
                          !done && !current && 'border-border bg-surface-2 text-muted',
                        )}
                        aria-hidden="true"
                      >
                        {done ? <Check className="size-4" /> : m.number}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                          <h2 className="font-display text-[13px] leading-relaxed text-foreground">{m.title}</h2>
                          {done && (
                            <Tag tone="accent" className="shrink-0">
                              Done
                            </Tag>
                          )}
                          {current && (
                            <Tag tone="primary" className="shrink-0">
                              {lessonReady ? 'Now' : 'Next'}
                            </Tag>
                          )}
                          {!done && !current && (
                            <span className="flex shrink-0 items-center gap-1 font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                              <Lock className="size-3" aria-hidden="true" />
                              Locked
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{m.summary}</p>
                        <p className="mt-2 font-display text-[9px] tracking-[0.12em] text-muted/80 uppercase">
                          {m.lessons} lessons · {m.minutes} min
                        </p>

                        {current && lessonReady && (
                          <PixelButton size="sm" className="mt-3.5" onClick={onStartLesson}>
                            <Play className="size-3" aria-hidden="true" />
                            Continue lesson
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </PixelButton>
                        )}
                      </div>
                    </div>
                    {i < list.length - 1 && (
                      <span aria-hidden="true" className="ml-[39px] block h-4 w-0.5 bg-border-strong/60" />
                    )}
                  </li>
                )
              })}
            </ol>
          </section>

          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-80">
            <Panel className="p-5">
              <div className="flex items-center gap-2.5">
                <SageFace size="sm" />
                <div>
                  <SectionLabel>Sage&apos;s plan</SectionLabel>
                  <p className="mt-1.5 font-display text-[10px] tracking-[0.12em] text-foreground uppercase">
                    {lessonReady ? 'Today · Module 04' : 'Up next'}
                  </p>
                </div>
              </div>

              {active && (
                <>
                  <h2 className="mt-4 text-balance font-display text-base leading-relaxed text-foreground">{active.title}</h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">
                    {lessonReady
                      ? '7 live steps · 3 min lesson · 2 min test. Sage writes on the board while she speaks.'
                      : 'Sage is scripting this module now. Until it lands, practise in the Gyms.'}
                  </p>

                  {lessonReady && (
                    <ul className="mt-4 space-y-1.5 border-t-2 border-dashed border-border pt-4 text-[13px] text-foreground">
                      {['The key phrase', 'The pattern', 'The bill — maths tool', 'Power phrase', 'Timed test'].map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <span className="size-1.5 shrink-0 bg-primary" aria-hidden="true" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-5 flex flex-col gap-2">
                    {lessonReady ? (
                      <PixelButton size="lg" className="w-full" onClick={onStartLesson}>
                        <Play className="size-3.5" aria-hidden="true" />
                        Start lesson
                      </PixelButton>
                    ) : (
                      <>
                        <PixelButton size="lg" className="w-full" onClick={onOpenGymWorld}>
                          <MapIcon className="size-3.5" aria-hidden="true" />
                          Open Gym World
                        </PixelButton>
                        <PixelButton variant="ghost" className="w-full" onClick={onStartLesson}>
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          Replay Module 04
                        </PixelButton>
                      </>
                    )}
                  </div>
                </>
              )}
            </Panel>

            <div className="grid grid-cols-3 gap-3">
              <Stat icon={<Zap className="size-3.5 text-primary" aria-hidden="true" />} label="XP" value={String(xp)} />
              <Stat icon={<Flame className="size-3.5 text-destructive" aria-hidden="true" />} label="Streak" value="4d" />
              <Stat icon={<MapIcon className="size-3.5 text-accent" aria-hidden="true" />} label="Gyms" value={`${clearedGyms.length}/4`} />
            </div>

            <Panel className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[11px] tracking-wide text-foreground uppercase">Gym World</h2>
                <Tag tone="accent">{openGyms} open</Tag>
              </div>
              <p className="mt-2.5 text-[13px] leading-relaxed text-muted">
                Real-life situations, each built from the modules Sage taught you. Hover a gym on the map, then step inside.
              </p>
              <PixelButton variant="ghost" className="mt-4 w-full" onClick={onOpenGymWorld}>
                <MapIcon className="size-3.5" aria-hidden="true" />
                Open the map
              </PixelButton>
            </Panel>
          </aside>
        </div>
      </main>
    </div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="border-2 border-border bg-surface p-3">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="font-display text-[13px] text-foreground">{value}</span>
      </div>
      <span className="mt-1.5 block font-display text-[9px] tracking-[0.14em] text-muted uppercase">{label}</span>
    </div>
  )
}
