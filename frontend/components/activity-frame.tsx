'use client'

import type { ReactNode } from 'react'
import { ArrowLeft, RotateCcw, Trophy } from 'lucide-react'
import type { WorldRound } from '@/lib/gym-worlds'
import { Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'

export interface ActivityOutcome {
  passed: boolean
  correct: number
  total: number
  note: string
}

interface ActivityFrameProps {
  round: WorldRound
  worldLabel: string
  onExit: () => void
  children: ReactNode
}

export function ActivityFrame({ round, worldLabel, onExit, children }: ActivityFrameProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background bg-dither">
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Back to the map">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Map</span>
          </PixelButton>
          <span className="truncate border-2 border-border bg-background px-2.5 py-1.5 font-display text-[10px] tracking-[0.1em] text-foreground uppercase">
            {worldLabel} {round.kind === 'manor' ? 'Final' : round.number}{' '}
            <span className="text-muted">· {round.title}</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Tag tone="primary">Activity</Tag>
          <Tag tone="muted">+{round.xp} XP</Tag>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 md:px-8 md:py-8">
        <div className="flex items-baseline gap-2.5 border-l-4 border-primary bg-surface/70 px-3 py-2">
          <span className="shrink-0 font-display text-[9px] tracking-[0.16em] text-primary uppercase">Goal</span>
          <p className="text-[13px] leading-relaxed text-foreground">{round.goal}</p>
        </div>
        <Panel className="min-w-0 p-4 md:p-5">{children}</Panel>
      </main>
    </div>
  )
}

interface ActivityResultProps {
  round: WorldRound
  outcome: ActivityOutcome
  onRetry: () => void
  onExit: () => void
  onCleared: () => void
}

export function ActivityResult({ round, outcome, onRetry, onExit, onCleared }: ActivityResultProps) {
  const { passed, correct, total, note } = outcome
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <SectionLabel>
            {round.kind === 'manor' ? 'Final' : round.number} · {round.title}
          </SectionLabel>
          <h2 className="mt-2 font-display text-base leading-relaxed text-foreground uppercase">
            {passed ? 'Activity cleared' : 'Not cleared yet'}
          </h2>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl leading-none text-primary tabular-nums">
            {correct}/{total}
          </p>
          <p className="mt-2 font-display text-[9px] tracking-[0.14em] text-muted uppercase">Tasks right</p>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2.5 border-2 border-border bg-background p-3">
        <SageFace size="sm" />
        <p className="text-[13px] leading-relaxed text-foreground">
          <span className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Sage · </span>
          {note}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {passed ? (
          <Tag tone="accent">
            <Trophy className="size-3" aria-hidden="true" />
            {round.badge}
          </Tag>
        ) : (
          <Tag tone="muted">Clear it to unlock the next house</Tag>
        )}
        <Tag tone="primary">+{round.xp} XP</Tag>
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        {passed ? (
          <>
            <PixelButton size="lg" className="flex-1" onClick={onCleared}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to the map
            </PixelButton>
            <PixelButton variant="ghost" size="lg" onClick={onRetry}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Play again
            </PixelButton>
          </>
        ) : (
          <>
            <PixelButton size="lg" className="flex-1" onClick={onRetry}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Try again
            </PixelButton>
            <PixelButton variant="ghost" size="lg" onClick={onExit}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to the map
            </PixelButton>
          </>
        )}
      </div>
    </div>
  )
}
