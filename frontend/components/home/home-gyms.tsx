import { Lock, Map as MapIcon, Trophy } from 'lucide-react'
import { GYMS, GYM_ROUNDS, type GymRound, type GymSpot } from '@/lib/academy-data'
import { Avatar, SectionLabel, Tag } from '@/components/kit'
import { cn } from '@/lib/utils'

const FEATURED_GYMS: GymRound[] = [GYM_ROUNDS.g1, GYM_ROUNDS.g2]
const REST_OF_MAP: GymSpot[] = GYMS.filter((gym) => !FEATURED_GYMS.some((featured) => featured.id === gym.id))

export function HomeGyms() {
  return (
    <section
      id="gyms"
      aria-labelledby="gyms-title"
      className="scroll-mt-16 border-t-2 border-border bg-background bg-dither"
    >
      <div className="mx-auto max-w-6xl px-5 py-16 md:px-8 md:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <SectionLabel>The Gym World</SectionLabel>
            <h2
              id="gyms-title"
              className="mt-3 text-balance font-display text-2xl leading-snug text-foreground md:text-4xl"
            >
              Sage teaches it. <span className="text-primary">Real life tests it.</span>
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted md:text-right">
            Step into a situation and hold the conversation. Ravi and Suresh talk back in Kannada — and Sage
            grades how you handled it.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 md:gap-5">
          {FEATURED_GYMS.map((gym) => {
            const opening = gym.turns[0].npc
            return (
              <article
                key={gym.id}
                className="group flex flex-col overflow-hidden border-2 border-border-strong bg-surface pixel-shadow"
              >
                <div className="relative aspect-[16/9] overflow-hidden border-b-2 border-border bg-screen">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={gym.scene}
                    alt={`Pixel-art scene of ${gym.title}`}
                    className="pixelated h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transition-none"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/85 via-transparent to-background/30"
                    aria-hidden="true"
                  />
                  <div className="scanlines pointer-events-none absolute inset-0 opacity-15" aria-hidden="true" />
                  <span className="absolute top-3 left-3">
                    <Tag tone="primary">{gym.number} · Gym</Tag>
                  </span>
                  <span className="absolute right-3 bottom-3">
                    <Tag>Timed · {Math.round(gym.timerSeconds / 60)} min</Tag>
                  </span>
                  <span className="absolute bottom-3 left-3 max-w-[65%] font-display text-[12px] leading-relaxed tracking-[0.08em] text-chalk uppercase drop-shadow-[2px_2px_0_var(--shadow)]">
                    {gym.title}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-4 md:p-5">
                  <p className="font-display text-[10px] leading-relaxed tracking-[0.1em] text-accent uppercase">
                    {gym.tagline}
                  </p>

                  <div className="mt-4 flex items-start gap-3 border-2 border-border bg-background/60 p-3">
                    <Avatar
                      src={gym.npc.portrait}
                      alt={`${gym.npc.name}, ${gym.npc.role}`}
                      size="lg"
                      className="size-14"
                    />
                    <div className="min-w-0">
                      <p className="font-kannada text-[17px] leading-snug text-chalk">{opening.kn}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted">“{opening.en}”</p>
                      <p className="mt-1.5 font-display text-[8px] tracking-[0.14em] text-muted uppercase">
                        {gym.npc.name} · {gym.npc.role}
                      </p>
                    </div>
                  </div>

                  <p className="mt-4">
                    <span className="font-display text-[9px] tracking-[0.14em] text-foreground uppercase">
                      Your goal
                    </span>
                    <span className="mt-1.5 block text-[13px] leading-relaxed text-foreground/85">{gym.goal}</span>
                  </p>

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
                    <span className="mr-1 font-display text-[8px] tracking-[0.14em] text-muted uppercase">
                      Recalls
                    </span>
                    {gym.modules.map((module) => (
                      <Tag key={module.id}>{module.title}</Tag>
                    ))}
                  </div>
                </div>
              </article>
            )
          })}
        </div>

        <div className="mt-4 border-2 border-border bg-surface/60">
          <div className="flex flex-col gap-2 border-b-2 border-border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-2 font-display text-[9px] tracking-[0.16em] text-muted uppercase">
              <MapIcon className="size-3.5 shrink-0" aria-hidden="true" />
              Elsewhere on the map
            </span>
            <span className="font-display text-[9px] tracking-[0.12em] text-muted uppercase">
              3 worlds · 4 gyms each
            </span>
          </div>
          <ul className="grid gap-0 sm:grid-cols-2">
            {REST_OF_MAP.map((gym, i) => (
              <li
                key={gym.id}
                className={cn(
                  'flex items-center gap-3 px-4 py-3.5',
                  i > 0 && 'border-t-2 border-border sm:border-t-0 sm:border-l-2',
                )}
              >
                <span
                  className="flex size-8 shrink-0 items-center justify-center border-2 border-border-strong bg-background text-muted"
                  aria-hidden="true"
                >
                  {gym.kind === 'manor' ? <Trophy className="size-4" /> : <Lock className="size-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[10px] leading-relaxed tracking-[0.08em] text-foreground uppercase">
                    {gym.number} · {gym.title}
                  </p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{gym.tagline}</p>
                </div>
                <span className="hidden shrink-0 font-display text-[8px] tracking-[0.12em] text-muted/80 uppercase md:block">
                  {gym.requires.length} gyms to open
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
