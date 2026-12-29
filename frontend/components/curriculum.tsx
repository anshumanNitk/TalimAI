'use client'

import { ArrowLeftRight, ArrowRight, Check, Flame, Lock, Map as MapIcon, Play, RefreshCw, RotateCcw, Zap } from 'lucide-react'
import { ACTIVE_MODULE_ID, GYMS, MODULES, type Profile } from '@/lib/academy-data'
import type { CurriculumModule } from '@/lib/api'
import { Avatar, Logo, Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { cn } from '@/lib/utils'

interface CurriculumProps {
  profile: Profile
  doneModules: string[]
  xp: number
  clearedGyms: string[]
  gymCount?: number
  openGymCount?: number
  onStartLesson: () => void
  onOpenGymWorld: () => void
  onChangeTrack: () => void
  onGeneratePlan?: () => void
  planBusy?: boolean
  /** Backend-generated modules. When provided, these are the source of truth. */
  backendModules?: CurriculumModule[]
  /** True while the backend curriculum is loading. */
  loading?: boolean
  /** True when the backend curriculum request failed. */
  error?: string | null
  /** Retry the backend curriculum fetch. */
  onRetry?: () => void
  /** Start a lesson for a specific backend module. */
  onStartModule?: (moduleId: string) => void
  /** Curriculum topic/goal from the backend, for the header. */
  topic?: string
  goal?: string
}

const MASTERY_LABEL: Record<string, string> = {
  not_started: 'Not started',
  learning: 'Learning',
  developing: 'Developing',
  mastered: 'Mastered',
}

export function Curriculum({
  profile,
  doneModules,
  xp,
  clearedGyms,
  gymCount,
  openGymCount,
  onStartLesson,
  onOpenGymWorld,
  onChangeTrack,
  onGeneratePlan,
  planBusy = false,
  backendModules,
  loading = false,
  error = null,
  onRetry,
  onStartModule,
  topic,
  goal,
}: CurriculumProps) {
  const hasBackend = Array.isArray(backendModules) && backendModules.length > 0
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  const active = demoMode ? MODULES.find((m) => !doneModules.includes(m.id)) : undefined
  const lessonReady = active?.id === ACTIVE_MODULE_ID
  const openGyms = openGymCount ?? (demoMode ? GYMS.filter((g) => g.requires.every((r) => clearedGyms.includes(r))).length : 0)

  const completedCount = hasBackend
    ? backendModules.filter((m) => m.status === 'completed').length
    : demoMode ? doneModules.length : 0
  const totalCount = hasBackend ? backendModules.length : demoMode ? MODULES.length : 0

  return (
    <div className="min-h-dvh bg-background bg-dither">
      <header className="border-b-2 border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Logo />
          <Tag className="hidden md:inline-flex">{topic ?? 'Your learning path'}</Tag>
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
              {topic ?? 'Your learning path'}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              {hasBackend
                ? goal || `${backendModules.length} modules. Sage teaches each one live on the board, then you prove it in a timed test and in the Gyms.`
                : 'Sage is preparing your modules and Gyms for your goal.'}
            </p>

            <div className="mt-7 flex items-center justify-between">
              <SectionLabel>Curriculum</SectionLabel>
              <span className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                {completedCount} of {totalCount} cleared
              </span>
            </div>

            {/* Loading state */}
            {loading && !hasBackend && (
              <div className="mt-3 flex flex-col gap-3" aria-busy="true" aria-live="polite">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-start gap-4 border-2 border-border bg-surface p-4">
                    <span className="size-12 shrink-0 animate-pulse border-2 border-border bg-surface-2" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <span className="block h-3 w-1/3 animate-pulse bg-surface-2" aria-hidden="true" />
                      <span className="block h-2.5 w-2/3 animate-pulse bg-surface-2" aria-hidden="true" />
                    </div>
                  </div>
                ))}
                <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                  Loading your learning path…
                </p>
              </div>
            )}

            {/* Error state */}
            {error && !hasBackend && !loading && (
              <div className="mt-3 border-2 border-destructive bg-surface p-5">
                <p className="font-display text-[11px] tracking-[0.1em] text-destructive uppercase">
                  Could not load your learning path
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
                {onRetry && (
                  <PixelButton size="sm" className="mt-4" onClick={onRetry}>
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    Try again
                  </PixelButton>
                )}
              </div>
            )}

            {/* Empty state — no backend curriculum yet */}
            {!loading && !error && !hasBackend && (
              <div className="mt-3 border-2 border-dashed border-border bg-surface p-6 text-center">
                <SageFace size="sm" className="mx-auto" />
                <p className="mt-3 font-display text-[12px] leading-relaxed text-foreground uppercase">
                  Your learning path is being prepared.
                </p>
                <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-muted">
                  Sage is designing modules, objectives and Gyms for your goal. Generate your plan to begin.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {onGeneratePlan && (
                    <PixelButton size="sm" onClick={onGeneratePlan} disabled={planBusy}>
                      <Zap className="size-3.5" aria-hidden="true" />
                      {planBusy ? 'Planning…' : 'Generate plan'}
                    </PixelButton>
                  )}
                  {onRetry && (
                    <PixelButton variant="ghost" size="sm" onClick={onRetry}>
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      Refresh
                    </PixelButton>
                  )}
                </div>
              </div>
            )}

            {/* Backend-generated modules */}
            {hasBackend && (
              <ol className="mt-3">
                {backendModules.map((m, i) => {
                  const done = m.status === 'completed'
                  // The first module that is not yet completed is always the
                  // current one — so clearing Module 01 unlocks Module 02.
                  const firstOpenIndex = backendModules.findIndex((mod) => mod.status !== 'completed')
                  const current = !done && i === firstOpenIndex
                  const masteryPct = Math.round((m.mastery ?? 0) * 100)
                  return (
                    <li key={m.id}>
                      <div
                        className={cn(
                          'flex items-start gap-4 border-2 p-4 transition-colors',
                          current && 'border-primary bg-surface-2 pixel-shadow',
                          done && 'border-border bg-surface',
                          !done && !current && 'border-border bg-surface opacity-70',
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
                          {done ? <Check className="size-4" /> : String(i + 1).padStart(2, '0')}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                            <h2 className="font-display text-[13px] leading-relaxed text-foreground">{m.name}</h2>
                            {done && (
                              <Tag tone="accent" className="shrink-0">
                                Done
                              </Tag>
                            )}
                            {current && (
                              <Tag tone="primary" className="shrink-0">
                                {m.status === 'in_progress' ? 'In progress' : 'Next'}
                              </Tag>
                            )}
                            {!done && !current && (
                              <span className="flex shrink-0 items-center gap-1 font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                                <Lock className="size-3" aria-hidden="true" />
                                Locked
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{m.description}</p>

                          {/* Mastery bar */}
                          <div className="mt-3 flex items-center gap-2">
                            <div className="h-1.5 w-24 border border-border bg-surface-2" aria-hidden="true">
                              <div className="h-full bg-primary" style={{ width: `${masteryPct}%` }} />
                            </div>
                            <span className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">
                              Mastery {masteryPct}%
                            </span>
                          </div>

                          {/* Subtopics + objectives */}
                          {m.subtopics.length > 0 && (
                            <ul className="mt-3 flex flex-col gap-2 border-t-2 border-dashed border-border pt-3">
                              {m.subtopics.map((sub) => (
                                <li key={sub.id}>
                                  <p className="font-display text-[10px] tracking-[0.08em] text-foreground uppercase">
                                    {sub.name}
                                  </p>
                                  {sub.description && (
                                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{sub.description}</p>
                                  )}
                                  {sub.objectives.length > 0 && (
                                    <ul className="mt-1.5 flex flex-col gap-1">
                                      {sub.objectives.map((obj) => (
                                        <li key={obj.id} className="flex items-start gap-1.5 text-[12px] leading-relaxed">
                                          <span
                                            className={cn(
                                              'mt-1 size-1.5 shrink-0',
                                              obj.mastery_status === 'mastered'
                                                ? 'bg-accent'
                                                : obj.mastery_status === 'not_started'
                                                  ? 'bg-border-strong'
                                                  : 'bg-primary',
                                            )}
                                            aria-hidden="true"
                                          />
                                          <span className="min-w-0 text-muted">
                                            {obj.description}
                                            <span className="ml-1.5 font-display text-[8px] tracking-[0.1em] text-muted/70 uppercase">
                                              {MASTERY_LABEL[obj.mastery_status] ?? obj.mastery_status}
                                            </span>
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          {current && onStartModule && (
                            <PixelButton size="sm" className="mt-3.5" onClick={() => onStartModule(m.id)}>
                              <Play className="size-3" aria-hidden="true" />
                              Start lesson
                              <ArrowRight className="size-3.5" aria-hidden="true" />
                            </PixelButton>
                          )}
                        </div>
                      </div>
                      {i < backendModules.length - 1 && (
                        <span aria-hidden="true" className="ml-[39px] block h-4 w-0.5 bg-border-strong/60" />
                      )}
                    </li>
                  )
                })}
              </ol>
            )}

            {/* Local demo modules — only when explicitly in demo mode */}
            {!hasBackend && !loading && !error && process.env.NEXT_PUBLIC_DEMO_MODE === 'true' && (
              <ol className="mt-3">
                {MODULES.map((m, i, list) => {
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
                          <h2 className="font-display text-[13px] leading-relaxed text-foreground">{m.title}</h2>
                          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{m.summary}</p>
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
            )}
          </section>

          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-80">
            <Panel className="p-5">
              <div className="flex items-center gap-2.5">
                <SageFace size="sm" />
                <div>
                  <SectionLabel>Sage&apos;s plan</SectionLabel>
                  <p className="mt-1.5 font-display text-[10px] tracking-[0.12em] text-foreground uppercase">
                    {hasBackend ? 'Your path' : lessonReady ? 'Today · Module 04' : 'Up next'}
                  </p>
                </div>
              </div>

              {hasBackend ? (
                <>
                  <h2 className="mt-4 text-balance font-display text-base leading-relaxed text-foreground">
                    {backendModules.find((m) => m.status !== 'completed')?.name ?? 'All modules cleared'}
                  </h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">
                    {backendModules.find((m) => m.status !== 'completed')?.description ??
                      'Every module is done. Head to the Gyms to prove it in real situations.'}
                  </p>
                  <div className="mt-5 flex flex-col gap-2">
                    <PixelButton size="lg" className="w-full" onClick={onOpenGymWorld}>
                      <MapIcon className="size-3.5" aria-hidden="true" />
                      Open Gym World
                    </PixelButton>
                  </div>
                </>
              ) : active ? (
                <>
                  <h2 className="mt-4 text-balance font-display text-base leading-relaxed text-foreground">{active.title}</h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">
                    {lessonReady
                      ? '7 live steps · 3 min lesson · 2 min test. Sage writes on the board while she speaks.'
                      : 'Sage is scripting this module now. Until it lands, practise in the Gyms.'}
                  </p>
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
              ) : null}
            </Panel>

            <div className="grid grid-cols-3 gap-3">
              <Stat icon={<Zap className="size-3.5 text-primary" aria-hidden="true" />} label="XP" value={String(xp)} />
              <Stat icon={<Flame className="size-3.5 text-destructive" aria-hidden="true" />} label="Streak" value="4d" />
              <Stat icon={<MapIcon className="size-3.5 text-accent" aria-hidden="true" />} label="Gyms" value={`${clearedGyms.length}/${gymCount ?? (demoMode ? GYMS.length : 0)}`} />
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
