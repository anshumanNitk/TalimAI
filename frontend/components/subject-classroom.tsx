'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Mic, Pause, Play, RotateCcw, SendHorizontal, SkipForward, X } from 'lucide-react'
import type { SubjectBlock, SubjectLesson, SubjectSegment } from '@/lib/subject-lessons'
import { Equalizer, PixelButton, SageFace } from '@/components/kit'
import { LessonToolPanel } from '@/components/lesson-tools'
import { LanguageSelect } from '@/components/language-select'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { startLiveVoice, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

const TYPE_TICK_MS = 22

function blockCost(block: SubjectBlock): number {
  switch (block.kind) {
    case 'bullets':
      return block.items.reduce((total, item) => total + item.length, 0)
    case 'facts':
      return block.items.reduce((total, item) => total + item.label.length + item.value.length, 0)
    default:
      return block.text.length
  }
}

function segmentCost(segment: SubjectSegment): number {
  return segment.blocks.reduce((total, block) => total + blockCost(block), 0)
}

function Caret() {
  return <span aria-hidden="true" className="ml-1 inline-block h-[0.82em] w-2.5 translate-y-[0.06em] animate-blink bg-primary" />
}

function BoardLine({ block, revealed }: { block: SubjectBlock; revealed: number }) {
  const cost = blockCost(block)
  const typing = revealed < cost

  if (block.kind === 'kicker') {
    return (
      <p className="flex items-center gap-2 font-display text-[10px] leading-relaxed tracking-[0.22em] text-primary uppercase">
        <span className="size-2 shrink-0 bg-primary" aria-hidden="true" />
        <span>
          {block.text.slice(0, revealed)}
          {typing && <Caret />}
        </span>
      </p>
    )
  }

  if (block.kind === 'title') {
    return (
      <h2 className="text-balance font-display text-[24px] leading-[1.35] text-chalk md:text-[38px]">
        {block.text.slice(0, revealed)}
        {typing && <Caret />}
      </h2>
    )
  }

  if (block.kind === 'note') {
    return (
      <p className="max-w-2xl text-[15px] leading-relaxed text-chalk/70 md:text-base">
        {block.text.slice(0, revealed)}
        {typing && <Caret />}
      </p>
    )
  }

  if (block.kind === 'rule') {
    return (
      <p className="inline-flex w-fit max-w-full items-center border-2 border-primary bg-primary/10 px-3 py-2 font-display text-[11px] leading-relaxed tracking-[0.08em] text-primary uppercase md:text-xs">
        <span>
          {block.text.slice(0, revealed)}
          {typing && <Caret />}
        </span>
      </p>
    )
  }

  if (block.kind === 'eq') {
    return (
      <p className="inline-flex w-fit max-w-full items-center border-2 border-border-strong bg-surface px-3.5 py-2.5 font-display text-[16px] leading-relaxed text-primary pixel-shadow-sm md:text-[22px]">
        <span>
          {block.text.slice(0, revealed)}
          {typing && <Caret />}
        </span>
      </p>
    )
  }

  if (block.kind === 'code') {
    return (
      <pre className="w-fit max-w-full overflow-x-auto border-2 border-border-strong bg-screen px-3.5 py-2.5 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-accent">
        {block.text.slice(0, revealed)}
        {typing && <Caret />}
      </pre>
    )
  }

  if (block.kind === 'bullets') {
    let cursor = 0
    return (
      <ul className="flex flex-col gap-2.5 text-[15px] leading-relaxed text-chalk/85 md:text-base">
        {block.items.map((item, i) => {
          const start = cursor
          cursor += item.length
          const shown = Math.max(0, Math.min(revealed - start, item.length))
          if (shown <= 0) return null
          return (
            <li key={i} className="flex items-start gap-2.5">
              <span className="mt-[9px] size-2 shrink-0 bg-primary" aria-hidden="true" />
              <span className="min-w-0">
                {item.slice(0, shown)}
                {shown < item.length && <Caret />}
              </span>
            </li>
          )
        })}
      </ul>
    )
  }

  if (block.kind !== 'facts') return null
  let cursor = 0
  return (
    <dl className="flex flex-wrap gap-2">
      {block.items.map((item, i) => {
        const start = cursor
        const itemCost = item.label.length + item.value.length
        cursor += itemCost
        const shown = Math.max(0, Math.min(revealed - start, itemCost))
        if (shown <= 0) return null
        const valueShown = item.value.slice(0, Math.max(0, shown - item.label.length))
        const finished = shown >= itemCost
        return (
          <div
            key={i}
            className={cn(
              'animate-pop border-2 bg-surface px-3 py-2',
              finished ? 'border-border-strong' : 'border-border',
            )}
          >
            <dt className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">{item.label}</dt>
            <dd className="mt-1 font-mono text-[13px] leading-relaxed whitespace-pre text-chalk">
              {shown > item.label.length ? valueShown : ''}
              {!finished && <Caret />}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function Board({ segment, chars }: { segment: SubjectSegment; chars: number }) {
  let cursor = 0
  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {segment.blocks.map((block, i) => {
        const start = cursor
        cursor += blockCost(block)
        const revealed = Math.max(0, Math.min(chars - start, blockCost(block)))
        if (revealed <= 0) return null
        return <BoardLine key={`${segment.id}-${i}`} block={block} revealed={revealed} />
      })}
    </div>
  )
}

function SageStage({ speaking }: { speaking: boolean }) {
  return (
    <div className="relative flex items-end justify-end">
      <div className="absolute top-1 right-2 z-10 flex items-center gap-2 border-2 border-border-strong bg-surface px-2 py-1.5">
        <span className="font-display text-[8px] tracking-[0.14em] text-muted uppercase">Sage</span>
        <Equalizer active={speaking} bars={4} />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/sage.webp"
        alt="Sage, your teacher"
        width={420}
        height={560}
        className={cn(
          'pixelated h-36 w-auto drop-shadow-[4px_4px_0_var(--shadow)] md:h-48 lg:h-56',
          speaking && 'animate-float',
        )}
      />
    </div>
  )
}

interface SubjectClassroomProps {
  lesson: SubjectLesson
  onExit: () => void
  onTestFinish: () => void
  renderTest: () => ReactNode
}

export function SubjectClassroom({ lesson, onExit, onTestFinish, renderTest }: SubjectClassroomProps) {
  const [phase, setPhase] = useState<'lesson' | 'test'>('lesson')
  const [pos, setPos] = useState({ seg: 0, chars: 0 })
  const [manualPaused, setManualPaused] = useState(false)
  const [askPaused, setAskPaused] = useState(false)
  const [askText, setAskText] = useState('')
  const [askReply, setAskReply] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const sessionIdRef = useRef(`subject-${Math.random().toString(36).slice(2, 10)}`)

  const segments = lesson.segments
  const segment = segments[pos.seg]
  const total = segmentCost(segment)
  const chars = Math.min(pos.chars, total)
  const typedDone = chars >= total
  const isLast = pos.seg === segments.length - 1
  const paused = manualPaused || askPaused
  const speaking = phase === 'lesson' && !paused && !typedDone

  useEffect(() => {
    if (phase !== 'lesson' || paused || typedDone) return
    const id = setTimeout(() => {
      setPos((p) => ({ ...p, chars: p.chars + 1 }))
    }, TYPE_TICK_MS)
    return () => clearTimeout(id)
  }, [phase, paused, typedDone, pos.seg, pos.chars])

  useEffect(() => {
    if (phase !== 'lesson' || paused || !typedDone || isLast) return
    const id = setTimeout(() => {
      setPos((p) => ({ seg: Math.min(segments.length - 1, p.seg + 1), chars: 0 }))
    }, segment.holdMs)
    return () => clearTimeout(id)
  }, [phase, paused, typedDone, isLast, pos.seg, segment.holdMs, segments.length])

  useEffect(() => {
    return () => {
      if (voiceTimer.current) clearTimeout(voiceTimer.current)
      voiceAbortRef.current?.abort()
      recorderRef.current?.cancel()
    }
  }, [])

  function goNext() {
    setAskReply(null)
    setAskPaused(false)
    setManualPaused(false)
    if (isLast) {
      setPhase('test')
      return
    }
    setPos((p) => ({ seg: Math.min(segments.length - 1, p.seg + 1), chars: 0 }))
  }

  async function submitAsk(raw?: string) {
    const query = (raw ?? askText).trim()
    if (!query) return
    setAskText('')
    setAskPaused(true)
    setListening(false)
    if (voiceTimer.current) clearTimeout(voiceTimer.current)

    // Ask the real Teacher agent first; fall back to the local reply if offline.
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: query,
        language: getStoredLanguage(),
        stage: 'academy',
      })
      if (res.text) {
        setAskReply(res.text)
        return
      }
    } catch {
      /* backend offline — use the local reply below */
    }
    const match = lesson.askReplies.find((reply) => reply.match.test(query))
    setAskReply(match?.text ?? lesson.fallbackReply)
  }

  function resumeLesson() {
    setAskReply(null)
    setAskPaused(false)
    setManualPaused(false)
  }

  async function toggleVoice() {
    if (voiceBusy) return
    if (listening) {
      recorderRef.current?.stop()
      return
    }
    setVoiceBusy(true)
    setVoiceError(null)
    const controller = new AbortController()
    voiceAbortRef.current = controller
    try {
      recorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: getStoredLanguage(),
        onCapturing: () => setListening(true),
        onPartial: setAskText,
        onProcessing: () => { setListening(false); setVoiceBusy(true) },
        onFinal: (text) => { recorderRef.current = null; setListening(false); setVoiceBusy(false); if (text.trim()) void submitAsk(text); else setVoiceError('I could not hear that. Please try again.') },
        onError: (message) => { recorderRef.current = null; setListening(false); setVoiceBusy(false); setVoiceError(message) },
      })
      setListening(true)
    } catch {
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  function reviewLesson() {
    setPhase('lesson')
    setPos({ seg: 0, chars: 0 })
    setManualPaused(false)
    setAskPaused(false)
    setAskReply(null)
  }

  if (phase === 'test') {
    return (
      <div className="flex min-h-dvh flex-col bg-background bg-dither">
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 md:px-5">
          <div className="flex min-w-0 items-center gap-2.5 md:gap-3">
            <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Exit test">
              <X className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Exit</span>
            </PixelButton>
            <span className="flex shrink-0 items-center gap-1.5 border border-accent px-1.5 py-1 font-display text-[9px] leading-none tracking-[0.14em] text-accent uppercase">
              <span className="size-1.5 animate-blink bg-accent" aria-hidden="true" />
              Test
            </span>
            <span className="truncate font-display text-[10px] tracking-[0.08em] text-foreground uppercase">
              {lesson.testTitle}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PixelButton variant="ghost" size="sm" onClick={reviewLesson}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Review lesson</span>
            </PixelButton>
            <PixelButton size="sm" onClick={onTestFinish}>
              <Check className="size-3.5" aria-hidden="true" />
              Finish test
            </PixelButton>
          </div>
        </header>

        <div className="border-b-2 border-border bg-surface-2 px-4 py-3 md:px-6">
          <div className="mx-auto flex w-full max-w-6xl items-start gap-2.5">
            <SageFace size="sm" className="size-8" />
            <p className="text-[13px] leading-relaxed text-chalk md:text-sm">{lesson.testNote}</p>
          </div>
        </div>

        <div className="min-w-0 flex-1">{renderTest()}</div>
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-screen">
      <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5 md:gap-4">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Exit lesson">
            <X className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Exit</span>
          </PixelButton>
          <span className="flex shrink-0 items-center gap-1.5 border border-accent px-1.5 py-1 font-display text-[9px] leading-none tracking-[0.14em] text-accent uppercase">
            <span className="size-1.5 animate-blink bg-accent" aria-hidden="true" />
            Live
          </span>
          <span className="truncate font-display text-[10px] tracking-[0.08em] text-foreground uppercase">
            {lesson.moduleTag}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 md:gap-3">
          <LanguageSelect className="hidden sm:inline-flex" />
          <span className="hidden items-center gap-1 md:flex" aria-hidden="true">
            {segments.map((s, i) => (
              <span
                key={s.id}
                className={cn(
                  'h-2.5 w-3',
                  i < pos.seg && 'bg-border-strong',
                  i === pos.seg && 'animate-blink bg-primary',
                  i > pos.seg && 'border border-border bg-transparent',
                )}
              />
            ))}
          </span>
          <PixelButton
            variant="ghost"
            size="sm"
            onClick={() => (paused ? resumeLesson() : setManualPaused(true))}
            aria-label={paused ? 'Resume lesson' : 'Pause lesson'}
          >
            {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
            <span className="hidden lg:inline">{paused ? 'Resume' : 'Pause'}</span>
          </PixelButton>
          <PixelButton variant="ghost" size="sm" onClick={goNext}>
            {isLast ? 'To test' : 'Next'}
            <SkipForward className="size-3.5" aria-hidden="true" />
          </PixelButton>
        </div>
      </header>

      <main className="relative min-h-0 flex-1 overflow-hidden bg-screen">
        <div className="h-full overflow-y-auto px-5 pt-6 pb-72 md:px-12 md:pt-8 md:pb-64 lg:px-16" aria-label="Lesson board">
          <div
            className={cn(
              'mx-auto flex w-full flex-col gap-6',
              segment.tool ? 'max-w-6xl lg:flex-row lg:items-start lg:gap-8' : 'max-w-4xl',
            )}
          >
            <div className="min-w-0 flex-1">
              <Board segment={segment} chars={chars} />

              {isLast && typedDone && (
                <div className="animate-rise mt-9 flex flex-col items-start gap-3 border-t-2 border-dashed border-border pt-6">
                  <p className="text-sm leading-relaxed text-chalk/75">{lesson.testBlurb}</p>
                  <PixelButton size="lg" onClick={() => setPhase('test')}>
                    <Play className="size-3.5" aria-hidden="true" />
                    Start module test
                  </PixelButton>
                </div>
              )}
            </div>

            {segment.tool && (
              <div className="w-full shrink-0 lg:w-[380px] xl:w-[430px]">
                <LessonToolPanel key={segment.id} tool={segment.tool} />
              </div>
            )}
          </div>
        </div>

        <div className="scanlines pointer-events-none absolute inset-0 z-10 opacity-35" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-72 bg-gradient-to-t from-screen via-screen/85 to-transparent"
          aria-hidden="true"
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 md:p-5">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-end gap-3">
            <div className="order-1 min-w-0 flex-1">
              <div className="border-2 border-border-strong bg-surface/95 px-3.5 py-3 pixel-shadow">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-display text-[9px] leading-none tracking-[0.16em] text-primary uppercase">
                    <span
                      className={cn('size-2', speaking ? 'animate-blink bg-accent' : 'bg-border-strong')}
                      aria-hidden="true"
                    />
                    Sage {speaking ? '· speaking' : paused ? '· paused' : '· ready'}
                  </span>
                  <Equalizer active={speaking} bars={6} className="hidden sm:inline-flex" />
                </div>
                <p aria-live="polite" className="mt-2.5 text-[14px] leading-relaxed text-chalk md:text-[15px]">
                  {segment.sage}
                </p>
              </div>
            </div>

            <div className="order-2 shrink-0 self-end">
              <SageStage speaking={speaking} />
            </div>

            <div className="pointer-events-auto order-3 w-full lg:order-first lg:w-72 xl:w-80">
              {askReply && (
                <div role="status" className="animate-rise mb-2 border-2 border-primary bg-surface p-3 pixel-shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-display text-[9px] tracking-[0.14em] text-primary uppercase">
                      <SageFace size="sm" className="size-6" />
                      Sage answers
                    </span>
                    <button
                      type="button"
                      onClick={resumeLesson}
                      className="cursor-pointer font-display text-[9px] tracking-[0.1em] text-accent uppercase underline-offset-2 hover:underline"
                    >
                      Resume ▶
                    </button>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-chalk">{askReply}</p>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitAsk()
                }}
                className="flex items-center gap-1.5 border-2 border-border-strong bg-surface p-1.5"
              >
                <label htmlFor="ask-sage-subject" className="sr-only">
                  Ask Sage a question
                </label>
                <input
                  id="ask-sage-subject"
                  value={askText}
                  onChange={(e) => setAskText(e.target.value)}
                  onFocus={() => setAskPaused(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      e.preventDefault()
                      submitAsk()
                    }
                  }}
                  placeholder={listening ? 'Listening… speak now' : 'Ask Sage anything…'}
                  className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
                />
                <button
                  type="button"
                  onClick={toggleVoice}
                  disabled={voiceBusy}
                  aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
                  aria-pressed={listening}
                  title="Voice input"
                  className={cn(
                    'flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 transition-colors',
                    listening
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border-strong bg-background text-foreground hover:border-accent hover:text-accent',
                  )}
                >
                  {listening ? (
                    <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" />
                  ) : (
                    <Mic className="size-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="submit"
                  disabled={listening || voiceBusy}
                  aria-label="Send question to Sage"
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground pixel-shadow-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                >
                  <SendHorizontal className="size-4" aria-hidden="true" />
                </button>
              </form>
              {(voiceBusy || listening || voiceError) && <p role="status" className="mt-2 text-xs text-muted">{voiceError || (listening ? 'Listening — stop speaking when finished.' : 'Connecting or processing…')}</p>}
              <p className="mt-1.5 hidden font-display text-[8px] tracking-[0.14em] text-muted uppercase lg:block">
                Type or speak · Sage answers from this lesson
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
