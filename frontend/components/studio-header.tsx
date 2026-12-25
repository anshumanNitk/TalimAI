'use client'

import { ArrowLeftRight, Map as MapIcon, Play, Zap } from 'lucide-react'
import type { Profile } from '@/lib/academy-data'
import { Avatar, Logo, PixelButton, Tag } from '@/components/kit'

interface StudioHeaderProps {
  tag: string
  profile: Profile
  xp: number
  onChangeTrack: () => void
  onStartLesson?: () => void
  onOpenMap?: () => void
}

export function StudioHeader({ tag, profile, xp, onChangeTrack, onStartLesson, onOpenMap }: StudioHeaderProps) {
  return (
    <header className="border-b-2 border-border bg-surface">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-5 md:px-8">
        <Logo />
        <Tag className="hidden md:inline-flex">{tag}</Tag>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 border-2 border-border bg-background px-2 py-1.5 font-display text-[10px] leading-none text-primary sm:flex">
            <Zap className="size-3" aria-hidden="true" />
            {xp} XP
          </span>
          {onOpenMap && (
            <PixelButton variant="ghost" size="sm" onClick={onOpenMap} aria-label="Open the activity gym map">
              <MapIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Gym map</span>
            </PixelButton>
          )}
          {onStartLesson && (
            <PixelButton variant="ghost" size="sm" onClick={onStartLesson} aria-label="Start live lesson">
              <Play className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Live lesson</span>
            </PixelButton>
          )}
          <PixelButton variant="ghost" size="sm" onClick={onChangeTrack} aria-label="Change track">
            <ArrowLeftRight className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Change track</span>
          </PixelButton>
          <div className="flex items-center gap-2 border-2 border-border bg-background py-1 pr-3 pl-1">
            <Avatar src={profile.avatar} alt={`${profile.name}'s avatar`} size="sm" className="size-7 border-0" />
            <span className="hidden text-xs text-foreground sm:block">{profile.name}</span>
          </div>
        </div>
      </div>
    </header>
  )
}
