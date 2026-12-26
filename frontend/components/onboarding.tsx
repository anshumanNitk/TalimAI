'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import {
  AVATARS,
  DEFAULT_PROFILE,
  TRACK_META,
  TRACKS,
  type Profile,
  type TrackId,
} from '@/lib/academy-data'
import { Equalizer, Logo } from '@/components/kit'
import { useTypewriter } from '@/lib/use-typewriter'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { playAudio, startRecording, type Recorder } from '@/lib/voice'
import { cn } from '@/lib/utils'

type Beat = 'name' | 'avatar' | 'track' | 'level' | 'goal' | 'build'

const BEATS: Beat[] = ['name', 'avatar', 'track', 'level', 'goal', 'build']

function sageLine(beat: Beat, name: string, level: string, track: TrackId): string {
  switch (beat) {
    case 'name':
      return "Namaskāra! I'm Sage — the one who'll be teaching you here. Before we begin… what should I call you?"
    case 'avatar':
      return `${name}! A good name. Now, who walks into the academy beside you? Pick the face you'll wear in the Gyms.`
    case 'track':
      return 'Ha! This is going to be fun. What shall I teach you?'
    case 'level':
      return TRACK_META[track].subjectLine
    case 'goal':
      return `"${level}" — an honest answer, I like that. Last thing: a real situation you want to handle out there?`
    case 'build':
      return `Then it's settled, ${name}. Give me a moment — I'm shaping six modules and preparing your first session.`
  }
}

function Choice({
  children,
  hint,
  selected,
  onClick,
}: {
  children: React.ReactNode
  hint?: string
  selected?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected ? true : undefined}
      onClick={onClick}
      className={cn(
        'group flex w-full cursor-pointer items-center gap-2.5 border-2 px-3 py-2.5 text-left transition-[transform,border-color,background-color] duration-100',
        'hover:translate-x-1 hover:border-primary hover:bg-surface-2',
        selected ? 'border-primary bg-surface-2' : 'border-border bg-background/70',
      )}
    >
      <span
        className={cn(
          'size-2 shrink-0 border-2',
          selected ? 'border-primary bg-primary' : 'border-muted group-hover:border-primary group-hover:bg-primary',
        )}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 font-mono text-[14px] leading-relaxed text-foreground md:text-[15px]">{children}</span>
      {hint && (
        <span className="hidden shrink-0 font-display text-[8px] tracking-[0.12em] text-muted uppercase sm:inline">{hint}</span>
      )}
      {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
    </button>
  )
}

export function Onboarding({
  onDone,
  initial,
  presetTrack,
  startAtTrack = false,
}: {
  onDone: (profile: Profile) => void
  initial?: Profile
  presetTrack?: TrackId
  startAtTrack?: boolean
}) {
  const startingTrack = initial?.track ?? presetTrack ?? 'kannada'
  const [step, setStep] = useState(() => (startAtTrack ? BEATS.indexOf('track') : 0))
  const [name, setName] = useState(initial?.name ?? '')
  const [avatar, setAvatar] = useState<string | null>(initial?.avatar ?? null)
  const [track, setTrack] = useState<TrackId>(startingTrack)
  const [level, setLevel] = useState(initial?.level ?? TRACK_META[startingTrack].levels[0])
  const [goal, setGoal] = useState(initial?.goal ?? TRACK_META[startingTrack].goals[0])
  const [originalProblem, setOriginalProblem] = useState('')
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  // Voice conversation with Sage (mic on by default; typing still available).
  const [micOn, setMicOn] = useState(true)
  const [listening, setListening] = useState(false)
  const [chatText, setChatText] = useState('')
  const [chatReply, setChatReply] = useState<string | null>(null)
  const [chatBusy, setChatBusy] = useState(false)
  const recorderRef = useRef<Recorder | null>(null)
  const stopAudioRef = useRef<(() => void) | null>(null)
  const sessionIdRef = useRef(`onboarding-${Math.random().toString(36).slice(2, 10)}`)

  useEffect(() => {
    return () => {
      stopAudioRef.current?.()
      recorderRef.current?.cancel()
    }
  }, [])

  async function sendChat(raw: string) {
    const text = raw.trim()
    if (!text || chatBusy) return
    setChatText('')
    setChatBusy(true)
    stopAudioRef.current?.()
    stopAudioRef.current = null
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: text,
        language: getStoredLanguage(),
        stage: 'onboarding',
      })
      const reply = res.text || 'Tell me a little more about what you want to learn.'
      setChatReply(reply)
      try {
        const spoken = await api.speak(reply, getStoredLanguage())
        if (spoken.audio_ref) stopAudioRef.current = playAudio(api.audioUrl(spoken.audio_ref))
      } catch {
        /* TTS unavailable — text reply still shows */
      }
    } catch {
      setChatReply('I could not reach the teacher just now — try again in a moment.')
    } finally {
      setChatBusy(false)
    }
  }

  async function toggleMic() {
    if (listening) {
      setListening(false)
      const rec = recorderRef.current
      recorderRef.current = null
      if (!rec) return
      try {
        const blob = await rec.stop()
        const result = await api.transcribe(blob, getStoredLanguage())
        if (result.transcript) await sendChat(result.transcript)
      } catch {
        /* transcription failed — typing still works */
      }
      return
    }
    try {
      recorderRef.current = await startRecording()
      setListening(true)
    } catch {
      setMicOn(false)
    }
  }

  const meta = TRACK_META[track]
  const beat = BEATS[step]
  const building = beat === 'build'
  const displayName = name.trim() || 'traveller'
  const line = sageLine(beat, displayName, level, track)
  const { shown, done, finish } = useTypewriter(line, 18)

  useEffect(() => {
    if (!building) return
    const finishBuild = setTimeout(
      () => {
        const profile: Profile = {
          name: name.trim() || 'Learner',
          avatar: avatar ?? DEFAULT_PROFILE.avatar,
          level,
          goal,
          track,
        }
        // Persist to the backend (best-effort; never block the UI on failure).
        void api
          .saveOnboarding({
            name: profile.name,
            avatar: profile.avatar,
            level: profile.level,
            goal: profile.goal,
            track: profile.track,
            description: originalProblem.trim(),
            original_problem: originalProblem.trim() || null,
          })
          .catch(() => {
            /* backend may be offline during local UI work */
          })
        onDoneRef.current(profile)
      },
      3200,
    )
    return () => clearTimeout(finishBuild)
  }, [building, name, avatar, level, goal, originalProblem, track])

  function next() {
    setStep((s) => Math.min(s + 1, BEATS.length - 1))
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      {/* dusk academy hall */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/onboarding.png"
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-85 motion-safe:animate-[scene-breathe_26s_ease-in-out_infinite] motion-reduce:animate-none"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/80 via-background/25 to-background/95"
        aria-hidden="true"
      />
      <div className="scanlines pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />

      {/* drifting lantern motes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {[
          { left: '14%', top: '34%', delay: '0s', size: 'size-1' },
          { left: '31%', top: '22%', delay: '1.4s', size: 'size-1.5' },
          { left: '58%', top: '28%', delay: '0.6s', size: 'size-1' },
          { left: '79%', top: '18%', delay: '2.1s', size: 'size-1.5' },
          { left: '88%', top: '44%', delay: '0.9s', size: 'size-1' },
          { left: '68%', top: '48%', delay: '1.8s', size: 'size-1' },
        ].map((m, i) => (
          <span
            key={i}
            className={cn('absolute animate-float bg-primary/70', m.size)}
            style={{ left: m.left, top: m.top, animationDelay: m.delay, animationDuration: `${3.6 + i * 0.4}s` }}
          />
        ))}
      </div>

      <header className="relative z-10 flex items-center justify-between px-4 py-4 md:px-8">
        <Logo />
        <div className="flex items-center gap-3">
          <span className="font-display text-[9px] tracking-[0.18em] text-muted uppercase">
            {building ? 'Shaping your path' : 'Introductions'}
          </span>
          <span className="hidden gap-1 sm:flex" aria-hidden="true">
            {BEATS.slice(0, 5).map((b, i) => (
              <span
                key={b}
                className={cn(
                  'h-2.5 w-5 border',
                  i < step
                    ? 'border-accent bg-accent'
                    : i === step
                      ? 'border-primary bg-primary'
                      : 'border-border-strong bg-surface-2/70',
                )}
              />
            ))}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-3 pt-2 pb-4 md:px-6 md:pb-7">
        <div className="relative my-auto w-full max-w-3xl">
          {/* Sage, standing on the dialogue box */}
          <div
            className={cn(
              'pointer-events-none relative z-0 flex justify-center md:justify-start md:pl-8',
              building ? 'animate-float' : 'motion-safe:animate-[sage-bob_3.4s_ease-in-out_infinite] motion-reduce:animate-none',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/sage.webp"
              alt=""
              className="h-40 w-auto max-w-none drop-shadow-[0_10px_0_rgba(5,4,10,0.35)] sm:h-52 md:h-64"
              style={{ marginBottom: '-2px' }}
            />
          </div>

          {/* dialogue box */}
          <div className="relative z-10 border-2 border-primary bg-surface/95 pixel-shadow-lg backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2 border-b-2 border-border px-4 py-2.5 md:px-5">
              <div className="flex items-center gap-2">
                <span className="bg-primary px-2 py-1 font-display text-[10px] leading-none tracking-[0.16em] text-primary-foreground uppercase">
                  Sage
                </span>
                {!done && <Equalizer active bars={3} className="h-3.5" />}
              </div>
              {step > 0 && !building && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="flex cursor-pointer items-center gap-1 font-display text-[9px] tracking-[0.14em] text-muted uppercase hover:text-foreground"
                >
                  <ArrowLeft className="size-3" aria-hidden="true" />
                  Back
                </button>
              )}
            </div>

            <div className="p-4 md:p-5">
              <p className="sr-only" aria-live="polite">
                {line}
              </p>
              <div onClick={() => !done && finish()} className="text-left" aria-hidden="true">
                <p className="min-h-[4.5rem] font-mono text-[15px] leading-relaxed text-foreground md:min-h-[3.5rem] md:text-[17px]">
                  {shown}
                  {!done && <span className="ml-0.5 inline-block h-[1.05em] w-[0.55em] translate-y-[0.16em] animate-blink bg-primary" />}
                </p>
              </div>

              {!building && (
                <div className="mt-3 border-t-2 border-dashed border-border pt-3">
                  {chatReply && (
                    <p className="mb-2 border-2 border-primary bg-background/80 px-3 py-2 text-[13px] leading-relaxed text-chalk">
                      <span className="font-display text-[9px] tracking-[0.14em] text-primary uppercase">Sage · </span>
                      {chatReply}
                    </p>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void sendChat(chatText)
                    }}
                    className="flex items-center gap-1.5 border-2 border-border-strong bg-background/80 p-1.5"
                  >
                    <label htmlFor="onboarding-chat" className="sr-only">
                      Talk to Sage
                    </label>
                    <input
                      id="onboarding-chat"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder={listening ? 'Listening… speak now' : 'Or type your answer…'}
                      className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-foreground placeholder:text-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void toggleMic()}
                      aria-label={listening ? 'Stop voice input' : 'Talk to Sage'}
                      aria-pressed={listening}
                      className={cn(
                        'flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 transition-colors',
                        listening
                          ? 'border-accent bg-accent text-accent-foreground'
                          : 'border-border-strong bg-surface text-foreground hover:border-accent hover:text-accent',
                      )}
                    >
                      {listening ? (
                        <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" />
                      ) : (
                        <span className="font-display text-[9px] tracking-[0.1em] uppercase">Mic</span>
                      )}
                    </button>
                    <button
                      type="submit"
                      disabled={!chatText.trim() || chatBusy}
                      aria-label="Send to Sage"
                      className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground transition-transform active:translate-x-[2px] active:translate-y-[2px] disabled:pointer-events-none disabled:opacity-40"
                    >
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </form>
                  <p className="mt-1.5 font-display text-[8px] tracking-[0.14em] text-muted/80 uppercase">
                    {micOn ? 'Mic ready · tap to talk, or type' : 'Type your answer'}
                  </p>
                </div>
              )}

              {done && (
                <div className="animate-rise mt-4">
                  {beat === 'name' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (name.trim()) next()
                      }}
                      className="flex flex-wrap items-center gap-2 border-2 border-border bg-background/80 px-3 py-2"
                    >
                      <label htmlFor="sage-name" className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                        My name is
                      </label>
                      <input
                        id="sage-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={24}
                        autoFocus
                        autoComplete="given-name"
                        placeholder="type it here…"
                        className="min-w-0 flex-1 border-b-2 border-dashed border-border-strong bg-transparent px-1 py-1 font-mono text-[16px] text-primary placeholder:text-muted/60 focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!name.trim()}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 border-2 border-primary bg-primary px-3 font-display text-[10px] tracking-wide text-primary-foreground uppercase pixel-shadow-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-40"
                      >
                        That&apos;s me
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                    </form>
                  )}

                  {beat === 'avatar' && (
                    <div role="group" aria-label="Pick your avatar" className="grid grid-cols-3 gap-2 sm:gap-3">
                      {AVATARS.map((a) => {
                        const selected = avatar === a.src
                        return (
                          <button
                            key={a.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setAvatar(a.src)
                              next()
                            }}
                            className={cn(
                              'group flex cursor-pointer flex-col items-center gap-1.5 border-2 p-2 transition-[transform,border-color,background-color] duration-100 hover:-translate-y-0.5 hover:border-primary hover:bg-surface-2',
                              selected ? 'border-primary bg-surface-2' : 'border-border bg-background/70',
                            )}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={a.src}
                              alt=""
                              width={96}
                              height={96}
                              className={cn(
                                'pixelated aspect-square w-full max-w-20 border-2 object-cover',
                                selected ? 'border-primary' : 'border-border group-hover:border-primary',
                              )}
                            />
                            <span
                              className={cn(
                                'font-display text-[8px] leading-tight tracking-[0.1em] uppercase sm:text-[9px]',
                                selected ? 'text-primary' : 'text-muted group-hover:text-foreground',
                              )}
                            >
                              {a.label}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {beat === 'track' && (
                    <div role="group" aria-label="What do you want to learn" className="flex flex-col gap-2">
                      {TRACKS.map((t) => (
                        <Choice
                          key={t.id}
                          selected={track === t.id}
                          hint={t.tag}
                          onClick={() => {
                            setTrack(t.id)
                            setLevel(TRACK_META[t.id].levels[0])
                            setGoal(TRACK_META[t.id].goals[0])
                            next()
                          }}
                        >
                          <span className="font-display text-[11px] tracking-wide text-foreground uppercase">{t.name}</span>
                          <span className="mt-1 block text-[13px] leading-relaxed text-muted">{t.desc}</span>
                        </Choice>
                      ))}
                    </div>
                  )}

                  {beat === 'level' && (
                    <div role="group" aria-label="Your starting level" className="flex flex-col gap-2">
                      {meta.levels.map((l) => (
                        <Choice
                          key={l}
                          selected={level === l}
                          onClick={() => {
                            setLevel(l)
                            next()
                          }}
                        >
                          {l}
                        </Choice>
                      ))}
                    </div>
                  )}

                  {beat === 'goal' && (
                    <div role="group" aria-label="A real situation you want to handle" className="flex flex-col gap-2">
                      {meta.goals.map((g) => (
                        <Choice
                          key={g}
                          selected={goal === g}
                          onClick={() => {
                            setGoal(g)
                            next()
                          }}
                        >
                          {g}
                        </Choice>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          next()
                        }}
                        className="mt-1 flex flex-col gap-2 border-2 border-dashed border-border bg-background/70 p-3"
                      >
                        <label
                          htmlFor="sage-original-problem"
                          className="font-display text-[9px] tracking-[0.14em] text-muted uppercase"
                        >
                          Or describe your real situation in your own words
                        </label>
                        <textarea
                          id="sage-original-problem"
                          value={originalProblem}
                          onChange={(e) => setOriginalProblem(e.target.value)}
                          rows={2}
                          maxLength={400}
                          placeholder="e.g. I need to present a project update to my team every Friday…"
                          className="w-full resize-none border-2 border-border bg-background px-2.5 py-2 font-mono text-[14px] leading-relaxed text-foreground placeholder:text-muted/60 focus:border-primary focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 self-end border-2 border-primary bg-primary px-3 font-display text-[10px] tracking-wide text-primary-foreground uppercase pixel-shadow-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                        >
                          Continue
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </button>
                      </form>
                    </div>
                  )}

                  {beat === 'build' && (
                    <ul className="flex flex-col gap-2">
                      {meta.buildLines.map((item, i) => (
                        <li
                          key={item}
                          className="animate-rise flex items-center gap-2 font-mono text-[13px] text-muted"
                          style={{ animationDelay: `${i * 520}ms` }}
                        >
                          <span className="size-2 shrink-0 bg-accent" aria-hidden="true" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          <p className="mt-3 text-center font-display text-[8px] tracking-[0.16em] text-muted/80 uppercase">
            {meta.footerNote}
          </p>
        </div>
      </main>
    </div>
  )
}
