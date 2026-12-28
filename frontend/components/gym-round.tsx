'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, Check, Clock, Mic, RotateCcw, SendHorizontal, Trophy, X } from 'lucide-react'
import type { GymRound, Profile } from '@/lib/academy-data'
import { Equalizer, Panel, PixelButton, SageFace, SectionLabel, Tag } from '@/components/kit'
import { LanguageSelect } from '@/components/language-select'
import { useTypewriter } from '@/lib/use-typewriter'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { startLiveVoice, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

function formatTime(totalSeconds: number) {
  const m = Math.floor(Math.max(0, totalSeconds) / 60)
  const s = Math.max(0, totalSeconds) % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Where the NPC's speech bubble floats inside each 16:9 scene, in percent of the frame. */
const SPEECH_ANCHORS: Record<string, { left: string; top: string; width: string }> = {
  g1: { left: '55%', top: '7%', width: '37%' },
  g2: { left: '41%', top: '5%', width: '37%' },
}
const DEFAULT_ANCHOR = { left: '54%', top: '7%', width: '36%' }

type Mode = 'npc' | 'choose' | 'listening'

interface GymRoundProps {
  gym: GymRound
  profile: Pick<Profile, 'name' | 'avatar'>
  onExit: () => void
  onCleared: (id: string) => void
}

export function GymRoundView({ gym, profile, onExit, onCleared }: GymRoundProps) {
  const [turnIndex, setTurnIndex] = useState(0)
  const [mode, setMode] = useState<Mode>('npc')
  const [youMsg, setYouMsg] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [micOn, setMicOn] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(gym.timerSeconds)
  const [finished, setFinished] = useState(false)
  const [showScorecard, setShowScorecard] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [session, setSession] = useState(0)
  // When the Teacher agent replies, its text overrides the scripted NPC line.
  const [npcOverride, setNpcOverride] = useState<string | null>(null)
  // Backend scorecard + progression result after the round is submitted.
  const [backendScore, setBackendScore] = useState<{
    percentage: number
    verdict: string
    remarks?: string
    badgeAwarded?: boolean
    gymCleared?: boolean
  } | null>(null)

  const replyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const sessionIdRef = useRef(`gym-${Math.random().toString(36).slice(2, 10)}`)
  const answersRef = useRef<{ turn: number; text: string }[]>([])

  const turn = gym.turns[turnIndex]
  const npcLine = npcOverride ?? turn.npc.roman
  const typed = useTypewriter(npcLine, 42, session)
  const total = Math.round(gym.rubric.reduce((sum, r) => sum + r.value, 0) / gym.rubric.length)
  const passed = total >= 60
  const timeLow = secondsLeft <= 30 && !finished

  useEffect(() => {
    if (finished) return
    if (secondsLeft <= 0) {
      endRound()
      return
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, finished])

  useEffect(() => {
    if (!finished && mode === 'npc' && typed.done) setMode('choose')
  }, [mode, typed.done, finished])

  useEffect(() => {
    return () => {
      if (replyTimer.current) clearTimeout(replyTimer.current)
      if (voiceTimer.current) clearTimeout(voiceTimer.current)
      voiceAbortRef.current?.abort()
      recorderRef.current?.cancel()
    }
  }, [])

  function endRound() {
    voiceAbortRef.current?.abort()
    recorderRef.current?.cancel()
    recorderRef.current = null
    if (replyTimer.current) clearTimeout(replyTimer.current)
    if (voiceTimer.current) clearTimeout(voiceTimer.current)
    setMicOn(false)
    setMode('choose')
    setFinished(true)
    setShowScorecard(true)
    submitGymAttempt()
  }

  /** Best-effort: persist the gym attempt + scorecard and apply progression. */
  function submitGymAttempt() {
    void (async () => {
      try {
        const attempt = await api.createAttempt({
          assessment_id: `gym-${gym.id}`,
          stage: 'gym',
          gym_id: gym.id,
          situation_id: gym.id,
        })
        const result = await api.submitAttempt(attempt.attempt_id, {
          answers: answersRef.current.map((a) => ({
            assessment_item_id: `turn-${a.turn}`,
            response_type: 'text',
            text_response: a.text,
          })),
          hints_used: 0,
        })
        const progression = (result.progression ?? {}) as {
          badge_awarded?: boolean
          gym_cleared?: boolean
        }
        const sc = await api.getScorecard(attempt.attempt_id)
        const card = sc.scorecard as
          | { percentage?: number; verdict?: string; remarks?: string }
          | null
        if (card && typeof card.percentage === 'number') {
          setBackendScore({
            percentage: card.percentage,
            verdict: card.verdict ?? 'partial',
            remarks: card.remarks,
            badgeAwarded: progression.badge_awarded,
            gymCleared: progression.gym_cleared,
          })
        }
      } catch {
        /* backend offline — the local scorecard still shows */
      }
    })()
  }

  async function send(raw: string) {
    const text = raw.trim()
    if (!text || mode !== 'choose' || finished) return
    setInput('')
    setMicOn(false)
    if (voiceTimer.current) clearTimeout(voiceTimer.current)
    setYouMsg(text)
    setMode('listening')
    answersRef.current.push({ turn: turnIndex, text })

    const next = turnIndex + 1
    const isLast = next >= gym.turns.length

    // Ask the Teacher agent (stage=gym) for the NPC's next line.
    let teacherLine: string | null = null
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: text,
        language: getStoredLanguage(),
        stage: 'gym',
        gym_id: gym.id,
        situation_id: gym.id,
      })
      if (res.text) teacherLine = res.display_text || res.text
    } catch {
      /* backend offline — fall back to the scripted NPC line */
    }

    replyTimer.current = setTimeout(() => {
      if (!isLast) {
        setNpcOverride(teacherLine)
        setTurnIndex(next)
        setMode('npc')
        setYouMsg(null)
      } else {
        endRound()
      }
    }, 1000)
  }

  async function toggleVoice() {
    if (finished || mode !== 'choose' || voiceBusy) return
    if (micOn) {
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
        onCapturing: () => setMicOn(true),
        onPartial: setInput,
        onProcessing: () => { setMicOn(false); setVoiceBusy(true) },
        onFinal: (text) => { recorderRef.current = null; setMicOn(false); setVoiceBusy(false); if (text.trim()) void send(text); else setVoiceError('I could not hear that. Please try again.') },
        onError: (message) => { recorderRef.current = null; setMicOn(false); setVoiceBusy(false); setVoiceError(message) },
      })
      setMicOn(true)
    } catch {
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  function replay() {
    voiceAbortRef.current?.abort()
    recorderRef.current?.cancel()
    recorderRef.current = null
    if (replyTimer.current) clearTimeout(replyTimer.current)
    if (voiceTimer.current) clearTimeout(voiceTimer.current)
    setTurnIndex(0)
    setMode('npc')
    setYouMsg(null)
    setInput('')
    setMicOn(false)
    setNpcOverride(null)
    setBackendScore(null)
    answersRef.current = []
    setSecondsLeft(gym.timerSeconds)
    setFinished(false)
    setShowScorecard(false)
    setSession((s) => s + 1)
  }

  const speechBubble = !finished ? (
    <div
      onClick={() => mode === 'npc' && typed.finish()}
      className={cn(
        'relative border-2 border-primary bg-screen/80 px-3.5 pt-3 pb-3 backdrop-blur-md pixel-shadow-lg',
        mode === 'npc' && 'cursor-pointer',
      )}
    >
      <div className="flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={gym.npc.portrait}
          alt=""
          width={56}
          height={56}
          className="pixelated size-9 shrink-0 border-2 border-primary object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[10px] leading-none tracking-[0.14em] text-primary uppercase">{gym.npc.name}</p>
          <p className="mt-1.5 truncate text-[10px] leading-none text-chalk/65">{gym.npc.role}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {mode === 'npc' && !typed.done ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                typed.finish()
              }}
              className="flex h-6 cursor-pointer items-center gap-1.5 border border-primary/60 bg-screen/70 px-1.5 font-display text-[8px] tracking-[0.12em] text-primary uppercase hover:bg-primary hover:text-primary-foreground"
            >
              Skip
              <Equalizer active bars={3} className="h-2.5" />
            </button>
          ) : mode === 'npc' ? (
            <Equalizer active bars={4} className="h-3.5" />
          ) : null}
          <span className="font-display text-[9px] tracking-[0.12em] text-chalk/60 uppercase tabular-nums">
            {turnIndex + 1}/{gym.turns.length}
          </span>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {npcLine}. {npcOverride ? '' : turn.npc.en}
      </p>
      <p
        aria-hidden="true"
        className="font-kannada mt-2.5 text-[clamp(1.15rem,2.3cqw,1.7rem)] leading-snug text-chalk max-md:text-[21px]"
      >
        {typed.shown}
        {!typed.done && (
          <span className="ml-1 inline-block h-[0.82em] w-[0.38em] translate-y-[0.1em] animate-blink bg-primary" />
        )}
      </p>
      <div className="min-h-[2.9rem]">
        {typed.done && (
          <>
            <p
              className="animate-rise mt-1 text-[clamp(0.7rem,1.35cqw,0.85rem)] leading-snug text-chalk/65 max-md:text-xs"
              style={{ animationDelay: '120ms' }}
            >
              {!npcOverride && turn.npc.en}
            </p>
          </>
        )}
      </div>

      {/* speech tail pointing down toward the speaker */}
      <span
        aria-hidden="true"
        className="absolute -bottom-[6px] left-7 size-3 rotate-45 border-r-2 border-b-2 border-primary bg-screen/80 backdrop-blur-md"
      />
    </div>
  ) : null

  const dock = finished ? null : (
    <div className="flex w-full flex-col items-end gap-2">
      {youMsg && (
        <div className="animate-rise pixel-shadow flex max-w-full items-start gap-2 border-2 border-accent bg-screen/80 px-2.5 py-2 backdrop-blur-md">
          <div className="min-w-0">
            <p className="font-display text-[8px] tracking-[0.14em] text-accent uppercase">{profile.name}</p>
            <p className="font-kannada mt-1 text-base leading-snug text-chalk">{youMsg}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={profile.avatar}
            alt=""
            width={40}
            height={40}
            className="pixelated size-8 shrink-0 border-2 border-accent object-cover"
          />
        </div>
      )}

      {mode === 'listening' && (
        <p className="animate-rise flex items-center gap-1.5 border-2 border-accent/60 bg-screen/80 px-2.5 py-1.5 font-display text-[9px] tracking-[0.14em] text-accent uppercase backdrop-blur-md">
          <Mic className="size-3.5" aria-hidden="true" />
          {gym.npc.name} is listening…
        </p>
      )}

      {mode === 'choose' && (
        <>
          <p className="flex items-center gap-1.5 border border-chalk/20 bg-screen/70 px-1.5 py-1 font-display text-[8px] tracking-[0.16em] text-chalk uppercase backdrop-blur-sm">
            <span className="h-px w-3 bg-chalk/60" aria-hidden="true" />
            What do you say?
          </p>
          <div role="group" aria-label="Suggested replies" className="flex w-full flex-col items-end gap-1.5">
            {turn.chips.map((chip, i) => (
              <button
                key={chip}
                type="button"
                onClick={() => send(chip)}
                style={{ animationDelay: `${i * 70}ms` }}
                className={cn(
                  'group pixel-shadow-sm animate-rise flex max-w-full cursor-pointer items-center gap-2 border-2 border-border-strong bg-screen/80 px-3 py-2 text-left backdrop-blur-md transition-[translate,border-color,background-color] duration-100 hover:-translate-x-1 hover:border-primary hover:bg-surface/90',
                  i % 2 === 1 && 'mr-3',
                )}
              >
                <span
                  className="size-2 shrink-0 border-2 border-chalk/50 group-hover:border-primary group-hover:bg-primary"
                  aria-hidden="true"
                />
                <span className="font-kannada text-[clamp(0.95rem,1.9cqw,1.2rem)] leading-snug text-chalk max-md:text-[17px]">{chip}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
            className="pixel-shadow flex w-full items-center gap-1.5 border-2 border-border-strong bg-screen/85 p-1.5 backdrop-blur-md"
          >
            <label htmlFor="gym-reply" className="sr-only">
              Say it in your own words to {gym.npc.name}
            </label>
            <input
              id="gym-reply"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
              }}
              placeholder={micOn ? 'Listening… speak in Kannada' : 'Or say it your way…'}
              className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-chalk placeholder:text-chalk/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={toggleVoice}
              disabled={voiceBusy}
              aria-label={micOn ? 'Stop voice input' : 'Speak your reply'}
              aria-pressed={micOn}
              title="Speak · Kannada (kn-IN)"
              className={cn(
                'flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 transition-colors',
                micOn
                  ? 'border-accent bg-accent text-accent-foreground'
                  : 'border-border-strong bg-surface text-foreground hover:border-accent hover:text-accent',
              )}
            >
              {micOn ? (
                <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" />
              ) : (
                <Mic className="size-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="submit"
              disabled={!input.trim() || voiceBusy || micOn}
              aria-label="Send your reply"
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground transition-transform active:translate-x-[2px] active:translate-y-[2px] disabled:pointer-events-none disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden="true" />
            </button>
          </form>
          {(voiceBusy || micOn || voiceError) && <p role="status" className="mt-1 text-xs text-chalk">{voiceError || (micOn ? 'Listening — stop speaking when finished.' : 'Connecting or processing…')}</p>}
          <p className="font-display text-[8px] tracking-[0.14em] text-chalk/60 uppercase [text-shadow:0_1px_0_var(--screen)]">
            Voice by Sarvam AI · kn-IN
          </p>
        </>
      )}
    </div>
  )

  const sageCard = finished ? (
    <div className="animate-rise pixel-shadow-lg w-full border-2 border-primary bg-screen/85 p-3.5 backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        <SageFace size="sm" />
        <div className="min-w-0">
          <p className="font-display text-[10px] tracking-[0.14em] text-primary uppercase">Sage</p>
          <p className="mt-0.5 truncate text-[10px] text-chalk/65">After the scene · {gym.title}</p>
        </div>
      </div>
      <p className="mt-2.5 font-mono text-sm leading-relaxed text-chalk">
        {passed ? "That's the whole scene. Let me show you what I heard." : 'Time is up. Let me show you what I heard.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <PixelButton size="sm" onClick={() => setShowScorecard(true)}>
          {passed ? 'See my scorecard' : 'See scorecard'}
        </PixelButton>
        <PixelButton size="sm" variant="ghost" onClick={replay}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Try again
        </PixelButton>
      </div>
    </div>
  ) : null

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-screen">
      {/* ambient backdrop: sharp full-bleed scene on small screens, softened frame glow on desktop */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={gym.scene}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover motion-safe:animate-[scene-breathe_34s_ease-in-out_infinite] motion-reduce:animate-none md:opacity-45 md:blur-[2px]"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-screen/80 via-screen/10 to-screen/85"
        aria-hidden="true"
      />
      <div className="scanlines pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />

      {/* HUD */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 px-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Back to the map">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Map</span>
          </PixelButton>
          <span className="truncate border-2 border-border bg-surface/90 px-2.5 py-1.5 font-display text-[10px] tracking-[0.1em] text-foreground uppercase backdrop-blur-sm">
            Gym {gym.number} <span className="text-muted">· {gym.title}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <LanguageSelect className="hidden sm:inline-flex" />
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            aria-expanded={notesOpen}
            className="flex h-9 cursor-pointer items-center gap-1.5 border-2 border-border-strong bg-surface/90 px-2.5 font-display text-[9px] tracking-[0.12em] text-foreground uppercase backdrop-blur-sm hover:border-primary hover:text-primary"
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Sage&apos;s notes</span>
          </button>
          <button
            type="button"
            onClick={replay}
            aria-label="Replay this scene"
            title="Replay scene"
            className="flex size-9 cursor-pointer items-center justify-center border-2 border-border-strong bg-surface/90 text-foreground backdrop-blur-sm hover:border-primary hover:text-primary"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </button>
          <div
            role="timer"
            aria-label={`Situation time left: ${formatTime(secondsLeft)}`}
            className={cn(
              'flex h-9 shrink-0 items-center gap-2 border-2 bg-surface/90 px-2.5 backdrop-blur-sm',
              timeLow ? 'border-destructive text-destructive' : 'border-border-strong text-foreground',
            )}
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span className="font-display text-[14px] tracking-wider tabular-nums">{formatTime(secondsLeft)}</span>
            {timeLow && <span className="size-1.5 animate-blink bg-destructive" aria-hidden="true" />}
          </div>
        </div>
      </header>

      {/* objective */}
      <div className="relative z-10 mx-auto w-full max-w-4xl px-3 md:px-5">
        <div className="flex items-baseline gap-2.5 border-l-4 border-primary bg-screen/60 px-3 py-2 backdrop-blur-sm [text-shadow:0_1px_0_var(--screen)]">
          <span className="shrink-0 font-display text-[9px] tracking-[0.16em] text-primary uppercase">Goal</span>
          <p className="text-[13px] leading-relaxed text-chalk">{gym.goal}</p>
        </div>
      </div>

      <main className="relative z-10 min-h-0 flex-1">
        {/* desktop: the scene is a framed 16:9 stage and the conversation floats inside it */}
        <div className="hidden h-full w-full px-3 pb-3 [container-type:size] md:block lg:px-5 lg:pb-4">
          <div className="flex h-full w-full items-center justify-center">
            <div
              className="relative overflow-hidden border-2 border-border-strong pixel-shadow-lg"
              style={{ width: 'min(100%, calc(100cqh * 16 / 9))', aspectRatio: '16 / 9' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={gym.scene}
                alt={`Pixel art scene: ${gym.title}`}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-screen/55 via-transparent to-screen/15"
                aria-hidden="true"
              />

              {!finished && (
                <div className="animate-rise absolute z-20" style={SPEECH_ANCHORS[gym.id] ?? DEFAULT_ANCHOR}>
                  {speechBubble}
                </div>
              )}

              {finished ? (
                <div className="absolute right-[2.5%] bottom-[3%] z-20 w-[clamp(17rem,33%,24rem)]">{sageCard}</div>
              ) : (
                dock && (
                  <div className="absolute right-[2.5%] bottom-[3%] z-20 w-[clamp(16.5rem,33%,24rem)]">{dock}</div>
                )
              )}
            </div>
          </div>
        </div>

        {/* small screens: full-bleed scene with the same pieces stacked above the dock */}
        <div className="flex h-full flex-col gap-2 overflow-y-auto px-3 pt-1 pb-3 md:hidden">
          {!finished && <div className="animate-rise">{speechBubble}</div>}
          <div className="mt-auto w-full pt-2">{finished ? sageCard : dock}</div>
        </div>
      </main>

      {/* Sage's notes sheet */}
      {notesOpen && (
        <>
          <button
            type="button"
            aria-label="Close notes"
            onClick={() => setNotesOpen(false)}
            className="absolute inset-0 z-30 cursor-default bg-screen/55"
          />
          <aside
            className="animate-rise pixel-shadow-lg absolute inset-y-0 right-0 z-40 flex w-[min(23rem,94vw)] flex-col border-l-2 border-primary bg-surface/95 backdrop-blur-sm"
            aria-label="Sage's notes"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <SageFace size="sm" className="size-8" />
                <SectionLabel>Sage&apos;s notes</SectionLabel>
              </div>
              <button
                type="button"
                onClick={() => setNotesOpen(false)}
                aria-label="Close notes"
                className="flex size-8 cursor-pointer items-center justify-center border-2 border-border bg-background text-muted hover:border-primary hover:text-primary"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div>
                <SectionLabel>Your goal</SectionLabel>
                <p className="mt-1.5 text-sm leading-relaxed text-foreground">{gym.goal}</p>
              </div>

              <div>
                <SectionLabel>Built from what Sage taught</SectionLabel>
                <ul className="mt-2.5 flex flex-col gap-2">
                  {gym.modules.map((m) => (
                    <li key={m.id} className="flex gap-2.5 border-2 border-border bg-background p-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center border border-accent font-display text-[9px] text-accent">
                        {m.id}
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-[10px] leading-relaxed tracking-[0.04em] text-foreground uppercase">
                          {m.title}
                        </p>
                        <p className="font-kannada mt-1 text-xs leading-relaxed text-muted">{m.recall}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <SectionLabel>How Sage scores you</SectionLabel>
                  {finished && <Tag tone="accent">{total}%</Tag>}
                </div>
                <ul className="mt-3 flex flex-col gap-3">
                  {gym.rubric.map((r) => (
                    <li key={r.label}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-foreground">{r.label}</span>
                        <span className="font-display text-[9px] tracking-wide text-muted">
                          {finished ? `${r.value}%` : '—'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full border border-border bg-surface-2">
                        <div
                          className={cn('h-full', finished ? 'bg-primary' : 'bg-border-strong')}
                          style={{ width: finished ? `${r.value}%` : '0%', transition: 'width 700ms steps(10, end)' }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Scored on the Kannada you actually use — not just whether you finish the round.
                </p>
              </div>

              <div className="flex items-start gap-2 border-2 border-border bg-background p-3">
                <p className="text-[13px] leading-relaxed text-foreground">
                  <span className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Sage · </span>
                  {gym.id === 'g1'
                    ? 'Numbers are the trap here. ನೂರ ಐವತ್ತು is 150 — listen for it before you agree on the fare.'
                    : 'Order the thing first, then the verb. ಸ್ವಲ್ಪ ಕಮ್ಮಿ ಸಕ್ಕರೆ ಕೊಡಿ keeps it polite.'}
                </p>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* scorecard */}
      {showScorecard && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scorecard-title"
        >
          <div className="animate-rise my-auto w-full max-w-lg">
            <Panel className="overflow-hidden p-0">
              <div className="flex items-start justify-between gap-3 border-b-2 border-border bg-surface-2 px-5 py-4">
                <div>
                  <SectionLabel>Gym {gym.number} · Situation round</SectionLabel>
                  <h2 id="scorecard-title" className="mt-2 font-display text-base leading-relaxed text-foreground uppercase">
                    {passed ? 'Situation cleared' : 'Situation ended'}
                  </h2>
                  <p className="mt-1 text-xs text-muted">{gym.title}</p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="text-right">
                    <p className="font-display text-4xl leading-none text-primary">{total}%</p>
                    <p className="mt-2 font-display text-[9px] tracking-[0.14em] text-muted uppercase">Grade {gym.grade}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScorecard(false)}
                    aria-label="Close scorecard"
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center border-2 border-border bg-background text-muted hover:border-primary hover:text-primary"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="p-5">
                <SectionLabel>Skill breakdown</SectionLabel>
                <ul className="mt-3 flex flex-col gap-3">
                  {gym.rubric.map((r, i) => (
                    <li key={r.label}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-foreground">{r.label}</span>
                        <span className="font-display text-[10px] text-chalk">{r.value}%</span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full border border-border bg-background">
                        <div
                          className="h-full bg-primary"
                          style={
                            {
                              '--w': `${r.value}%`,
                              animation: 'growbar 800ms steps(12, end) both',
                              animationDelay: `${i * 110}ms`,
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex items-start gap-2.5 border-2 border-border bg-background p-3">
                  <SageFace size="sm" />
                  <p className="text-[13px] leading-relaxed text-foreground">
                    <span className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Sage · </span>
                    {gym.feedback}
                  </p>
                </div>

                {backendScore && (
                  <div className="mt-4 border-2 border-dashed border-border bg-background p-3">
                    <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                      Sage&apos;s evaluation
                    </p>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-foreground">
                      Score {Math.round(backendScore.percentage)}% ·{' '}
                      <span className="text-accent uppercase">{backendScore.verdict}</span>
                    </p>
                    {backendScore.remarks && (
                      <p className="mt-1 text-[12px] leading-relaxed text-muted">{backendScore.remarks}</p>
                    )}
                    {backendScore.badgeAwarded && (
                      <p className="mt-1.5 text-[12px] leading-relaxed text-accent">
                        Badge awarded · Gym cleared
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Tag tone="primary">+{gym.xp} XP</Tag>
                  {passed && (
                    <Tag tone="accent">
                      <Trophy className="size-3" aria-hidden="true" />
                      {gym.badge}
                    </Tag>
                  )}
                  <Tag tone="muted">
                    <Check className="size-3" aria-hidden="true" />
                    {Math.max(0, gym.timerSeconds - secondsLeft)}s used
                  </Tag>
                </div>

                <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                  {passed ? (
                    <PixelButton size="lg" className="flex-1" onClick={() => onCleared(gym.id)}>
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      Back to the map
                    </PixelButton>
                  ) : (
                    <PixelButton size="lg" className="flex-1" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Replay round
                    </PixelButton>
                  )}
                  {passed && (
                    <PixelButton variant="ghost" size="lg" onClick={replay}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Replay
                    </PixelButton>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
