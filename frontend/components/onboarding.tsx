'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import {
  AVATARS,
  DEFAULT_PROFILE,
  TRACK_META,
  type Profile,
  type TrackId,
} from '@/lib/academy-data'
import { Equalizer, Logo } from '@/components/kit'
import { useTypewriter } from '@/lib/use-typewriter'
import { api } from '@/lib/api'
import { getStoredLanguage, setStoredLanguage } from '@/lib/language'
import { playAudio, startLiveVoice, streamSpeak, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

type Beat = 'name' | 'avatar' | 'track' | 'level' | 'goal' | 'build'

const BEATS: Beat[] = ['name', 'avatar', 'track', 'level', 'goal', 'build']

function sageLine(
  beat: Beat,
  name: string,
  level: string,
  track: TrackId,
  languageLabel?: string,
): string {
  switch (beat) {
    case 'name':
      return "Hello! I'm Sage — the one who'll be teaching you here. Before we begin… what should I call you?"
    case 'avatar':
      return `${name}! A good name. Now, who walks into the academy beside you? Pick the face you'll wear in the Gyms.`
    case 'track':
      return 'Ha! This is going to be fun. What shall I teach you?'
    case 'level':
      return languageLabel
        ? `${languageLabel}! My favourite subject. And where are you starting from?`
        : TRACK_META[track].subjectLine
    case 'goal':
      return `"${level}" — an honest answer, I like that. Last thing: a real situation you want to handle out there?`
    case 'build':
      return `Then it's settled, ${name}. Give me a moment — I'm shaping your modules and preparing your first session.`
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

  // Dynamic intent flow (Prism classifies the learner's free-form goal).
  const [intentText, setIntentText] = useState('')
  const [intentDomain, setIntentDomain] = useState<string | null>(null)
  const [intentBusy, setIntentBusy] = useState(false)
  const [intentError, setIntentError] = useState<string | null>(null)
  const [chosenLanguage, setChosenLanguage] = useState<string | null>(null)
  const [chosenTopic, setChosenTopic] = useState<string | null>(null)
  const [buildError, setBuildError] = useState<string | null>(null)
  const [buildAttempt, setBuildAttempt] = useState(0)
  // Reveal Sage's line only after the matching audio has actually started.
  const [typingLine, setTypingLine] = useState('')

  const LANGUAGE_OPTIONS = [
    { code: 'hi-IN', label: 'Hindi' },
    { code: 'en-IN', label: 'English' },
    { code: 'kn-IN', label: 'Kannada' },
    { code: 'ta-IN', label: 'Tamil' },
    { code: 'te-IN', label: 'Telugu' },
    { code: 'ml-IN', label: 'Malayalam' },
    { code: 'mr-IN', label: 'Marathi' },
    { code: 'bn-IN', label: 'Bengali' },
    { code: 'gu-IN', label: 'Gujarati' },
  ]

  // Domain choices shown when the learner picks instead of typing. "Languages"
  // leads to the language list; the others lead to their topic list.
  const DOMAIN_OPTIONS: { id: string; name: string; desc: string; hint: string }[] = [
    {
      id: 'language',
      name: 'Languages',
      desc: 'Speak, understand and hold a real conversation in a new language.',
      hint: 'Spoken · any language',
    },
    {
      id: 'mathematics',
      name: 'Maths',
      desc: 'Plot quadratics and solve equations step by step.',
      hint: 'Graphs & equations',
    },
    {
      id: 'coding',
      name: 'Coding',
      desc: 'Write code, run samples and pass a test suite.',
      hint: 'Logic & code',
    },
    {
      id: 'public_speaking',
      name: 'Public Speaking',
      desc: 'Present, persuade and handle questions with confidence.',
      hint: 'Voice · en-IN',
    },
  ]

  const TOPIC_OPTIONS: Record<string, { id: string; label: string }[]> = {
    mathematics: [
      { id: 'quadratics', label: 'Quadratics & graphs' },
      { id: 'equations', label: 'Simultaneous equations' },
      { id: 'algebra', label: 'Algebra basics' },
      { id: 'geometry', label: 'Geometry' },
    ],
    coding: [
      { id: 'loops', label: 'Loops' },
      { id: 'functions', label: 'Functions' },
      { id: 'debugging', label: 'Debugging' },
      { id: 'data_structures', label: 'Data structures' },
    ],
    public_speaking: [
      { id: 'openings', label: 'Strong openings' },
      { id: 'project_updates', label: 'Project updates' },
      { id: 'handling_questions', label: 'Handling tough questions' },
      { id: 'storytelling', label: 'Storytelling' },
    ],
  }

  /** Local keyword fallback so intent works even if the backend is unreachable. */
  function localClassify(text: string): { domain: string; language_code?: string } {
    const t = text.toLowerCase()
    const langMap: { code: string; words: string[] }[] = [
      { code: 'hi-IN', words: ['hindi', 'हिंदी', 'हिन्दी'] },
      { code: 'en-IN', words: ['english', 'अंग्रेज़ी', 'अंग्रेजी'] },
      { code: 'kn-IN', words: ['kannada', 'ಕನ್ನಡ'] },
      { code: 'ta-IN', words: ['tamil', 'தமிழ்'] },
      { code: 'te-IN', words: ['telugu', 'తెలుగు'] },
      { code: 'ml-IN', words: ['malayalam', 'മലയാളം'] },
      { code: 'mr-IN', words: ['marathi', 'मराठी'] },
      { code: 'bn-IN', words: ['bengali', 'বাংলা'] },
      { code: 'gu-IN', words: ['gujarati', 'ગુજરાતી'] },
    ]
    const foundLang = langMap.find((l) => l.words.some((w) => t.includes(w)))
    if (foundLang) return { domain: 'language', language_code: foundLang.code }
    if (/(math|algebra|equation|graph|quadratic|geometry|number)/.test(t)) {
      return { domain: 'mathematics' }
    }
    if (/(cod|program|python|javascript|loop|function|debug|software)/.test(t)) {
      return { domain: 'coding' }
    }
    if (/(speak|present|public|speech|interview|stage|audience)/.test(t)) {
      return { domain: 'public_speaking' }
    }
    if (/(language|speak|talk|conversation|fluent)/.test(t)) {
      return { domain: 'language' }
    }
    return { domain: 'language' }
  }

  async function classifyIntent(overrideText?: string) {
    const text = (overrideText ?? intentText).trim()
    if (!text || intentBusy) return
    setIntentBusy(true)
    setIntentError(null)
    let domain: string
    let languageCode: string | undefined
    try {
      const res = await api.classifyIntent(text)
      domain = res.domain
      languageCode = res.language_code
    } catch {
      // Backend unreachable — fall back to local keyword classification.
      const local = localClassify(text)
      domain = local.domain
      languageCode = local.language_code
    }
    try {
      // A new domain means a new topic — drop the previous topic's chat memory.
      resetSession()
      setIntentDomain(domain)
      if (domain === 'language') {
        if (languageCode) {
          setChosenLanguage(languageCode)
          setStoredLanguage(languageCode)
          setTrack('kannada')
          setLevel(TRACK_META.kannada.levels[0])
          setGoal(text)
          next()
          return
        }
        setChosenLanguage(null)
      } else {
        setChosenTopic(null)
      }
    } finally {
      setIntentBusy(false)
    }
  }

  function pickLanguage(code: string, label: string) {
    resetSession()
    setChosenLanguage(code)
    // Persist the chosen language so Sage speaks and listens in it everywhere.
    setStoredLanguage(code)
    setTrack('kannada')
    setLevel(TRACK_META.kannada.levels[0])
    setGoal(`Learn ${label} for real situations`)
    rememberAnswer(`I want to learn ${label}.`)
    next()
  }

  function pickTopic(domain: string, topicId: string, label: string) {
    resetSession()
    setChosenTopic(topicId)
    // A language chosen in an earlier onboarding must not become the
    // explanation/TTS language for a maths, coding or speaking course.
    setStoredLanguage('en-IN')
    const t: TrackId =
      domain === 'mathematics' ? 'maths' : domain === 'coding' ? 'coding' : 'public_speaking'
    setTrack(t)
    setLevel(TRACK_META[t].levels[0])
    setGoal(label)
    rememberAnswer(`I want to learn ${label}.`)
    next()
  }

  // Voice conversation with Sage (mic on by default; typing still available).
  const [micOn, setMicOn] = useState(true)
  const [listening, setListening] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [chatText, setChatText] = useState('')
  const [chatReply, setChatReply] = useState<string | null>(null)
  const [chatBusy, setChatBusy] = useState(false)
  const recorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const stopAudioRef = useRef<(() => void) | null>(null)
  // A fresh onboarding session on every mount so a previous topic's chat
  // memory never bleeds into a new onboarding run.
  const sessionIdRef = useRef<string>('')
  if (!sessionIdRef.current) {
    const fresh = `onboarding-${Math.random().toString(36).slice(2, 10)}`
    sessionIdRef.current = fresh
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('talim.onboarding.session', fresh)
    }
  }

  useEffect(() => {
    return () => {
      stopAudioRef.current?.()
      voiceAbortRef.current?.abort()
      recorderRef.current?.cancel()
    }
  }, [])

  const speakLang = chosenLanguage ?? getStoredLanguage()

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
        language: speakLang,
        stage: 'onboarding',
      })
      const reply = res.text || 'Tell me a little more about what you want to learn.'
      setChatReply(reply)
      // Speak the reply with streaming TTS (complete-file fallback).
      const handle = streamSpeak({
        text: reply,
        languageCode: speakLang,
        onError: () => {
          void api
            .speak(reply, speakLang)
            .then((spoken) => {
              if (spoken.audio_ref) stopAudioRef.current = playAudio(api.audioUrl(spoken.audio_ref))
            })
            .catch(() => {
              /* TTS unavailable — text reply still shows */
            })
        },
      })
      stopAudioRef.current = () => handle.stop()
    } catch {
      setChatReply('I could not reach the teacher just now — try again in a moment.')
    } finally {
      setChatBusy(false)
    }
  }

  /** Record a beat answer with the Teacher so Sage remembers the conversation. */
  function rememberAnswer(text: string) {
    const trimmed = text.trim()
    if (!trimmed) return
    void api
      .teacherTurn({
        session_id: sessionIdRef.current,
        message: trimmed,
        language: speakLang,
        stage: 'onboarding',
      })
      .catch(() => {
        /* memory is best-effort; never block onboarding */
      })
  }

  /** Start a fresh teacher conversation so a previous topic's memory is dropped. */
  function resetSession() {
    const fresh = `onboarding-${Math.random().toString(36).slice(2, 10)}`
    sessionIdRef.current = fresh
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('talim.onboarding.session', fresh)
    }
    setChatReply(null)
  }

  /** Route any learner utterance (typed or spoken) to the current beat. */
  async function handleUtterance(raw: string) {
    const text = raw.trim()
    if (!text) return
    if (beat === 'name') {
      setName(text.slice(0, 24))
      setChatText('')
      next()
    } else if (beat === 'track') {
      setChatText('')
      setIntentText(text)
      await classifyIntent(text)
    } else if (beat === 'goal') {
      setChatText('')
      setOriginalProblem(text)
      next()
    } else {
      await sendChat(text)
    }
  }

  async function toggleMic() {
    if (voiceBusy) return
    if (listening) {
      recorderRef.current?.stop()
      return
    }
    setVoiceBusy(true)
    setVoiceError(null)
    stopAudioRef.current?.()
    stopAudioRef.current = null
    const controller = new AbortController()
    voiceAbortRef.current = controller
    try {
      recorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: speakLang,
        onCapturing: () => setListening(true),
        onPartial: setChatText,
        onProcessing: () => { setListening(false); setVoiceBusy(true) },
        onFinal: (text) => {
          recorderRef.current = null
          setListening(false)
          setVoiceBusy(false)
          if (text.trim()) void handleUtterance(text)
          else setVoiceError('I could not hear that. Please try again or type your answer.')
        },
        onError: (message) => {
          recorderRef.current = null
          setListening(false)
          setVoiceBusy(false)
          setVoiceError(message)
        },
      })
      setListening(true)
      setMicOn(true)
    } catch {
      setListening(false)
      setMicOn(false)
      setVoiceError('Microphone unavailable. Check browser permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  const meta = TRACK_META[track]
  const beat = BEATS[step]
  const building = beat === 'build'
  const displayName = name.trim() || 'traveller'
  // Goal options: for the language track, use the chosen language's name so
  // the goals are not hardcoded to Kannada.
  const chosenLangLabel =
    LANGUAGE_OPTIONS.find((l) => l.code === chosenLanguage)?.label ?? 'Kannada'
  const line = sageLine(
    beat,
    displayName,
    level,
    track,
    track === 'kannada' ? chosenLangLabel : undefined,
  )
  const { shown, done, finish } = useTypewriter(line, 12, line, building || typingLine === line)
  const goalOptions =
    track === 'kannada'
      ? [
          `Order food & ride autos in ${chosenLangLabel}`,
          `Make small talk with neighbours in ${chosenLangLabel}`,
          `Handle a visit to the clinic in ${chosenLangLabel}`,
        ]
      : meta.goals

  // Sage speaks each onboarding line (streaming TTS, complete-file fallback).
  useEffect(() => {
    if (building) return
    let cancelled = false
    let fellBack = false
    let stopFallback: (() => void) | null = null
    // Autoplay can be blocked before the first user gesture. Keep onboarding
    // usable even when the browser never starts audio or the service is slow.
    const revealTimer = setTimeout(() => {
      if (!cancelled) setTypingLine(line)
    }, 3000)

    const fallback = async () => {
      if (cancelled || fellBack) return
      fellBack = true
      try {
        const res = await api.speak(line, speakLang)
        if (cancelled) return
        if (!res.audio_ref) {
          setTypingLine(line)
          return
        }
        stopFallback = playAudio(api.audioUrl(res.audio_ref), undefined, () => setTypingLine(line))
        stopAudioRef.current = stopFallback
      } catch {
        if (!cancelled) setTypingLine(line)
        /* TTS unavailable — text still shows */
      }
    }

    const handle = streamSpeak({
      text: line,
      languageCode: speakLang,
      onPlaybackStart: () => setTypingLine(line),
      onError: () => {
        void fallback()
      },
    })
    stopAudioRef.current = () => handle.stop()

    return () => {
      cancelled = true
      clearTimeout(revealTimer)
      handle.stop()
      stopFallback?.()
    }
  }, [line, building, speakLang])

  useEffect(() => {
    if (!building) return
    let cancelled = false
    setBuildError(null)
    const finishBuild = setTimeout(
      () => {
        const profile: Profile = {
          name: name.trim() || 'Learner',
          avatar: avatar ?? DEFAULT_PROFILE.avatar,
          level,
          goal,
          track,
          domain: intentDomain ?? undefined,
          topic:
            chosenTopic ??
            (intentDomain === 'language'
              ? LANGUAGE_OPTIONS.find((option) => option.code === chosenLanguage)?.label.toLowerCase()
              : undefined),
          targetLanguage: speakLang,
        }
        // Persist the profile BEFORE handing off to plan generation. The plan
        // endpoint reads the saved profile, so firing this without awaiting
        // caused plan generation to fail on the first attempt.
        void (async () => {
          try {
            const saved = await api.saveOnboarding({
              name: profile.name,
              avatar: profile.avatar,
              level: profile.level,
              goal: profile.goal,
              track: profile.track,
              description: originalProblem.trim(),
              original_problem: originalProblem.trim() || null,
              preferred_language: speakLang,
              domain: intentDomain ?? undefined,
              topic: profile.topic,
              language_code: chosenLanguage ?? undefined,
              fresh_start: true,
            })
            profile.originalProblemId = saved.original_problem_id
          } catch {
            if (!cancelled) setBuildError('Could not save your choices. Please try again.')
            return
          }
          if (!cancelled) onDoneRef.current(profile)
        })()
      },
      3200,
    )
    return () => {
      cancelled = true
      clearTimeout(finishBuild)
    }
  }, [building, name, avatar, level, goal, originalProblem, track, speakLang, intentDomain, chosenTopic, chosenLanguage, buildAttempt])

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
                      void handleUtterance(chatText)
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
                      disabled={voiceBusy}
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
                      disabled={!chatText.trim() || chatBusy || listening || voiceBusy}
                      aria-label="Send to Sage"
                      className="flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 border-primary bg-primary text-primary-foreground transition-transform active:translate-x-[2px] active:translate-y-[2px] disabled:pointer-events-none disabled:opacity-40"
                    >
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </form>
                  <p className="mt-1.5 font-display text-[8px] tracking-[0.14em] text-muted/80 uppercase">
                    {listening ? 'Listening · stop speaking when finished' : voiceBusy ? 'Connecting or processing…' : micOn ? 'Tap mic and speak, or type' : 'Type your answer'}
                  </p>
                  {voiceError && <p role="alert" className="mt-2 text-xs text-destructive">{voiceError}</p>}
                </div>
              )}

              {done && (
                <div className="animate-rise mt-4">
                  {beat === 'name' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (name.trim()) {
                          rememberAnswer(`My name is ${name.trim()}.`)
                          next()
                        }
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
                    <div className="flex flex-col gap-3">
                      {!intentDomain && (
                        <>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              void classifyIntent()
                            }}
                            className="flex flex-col gap-2 border-2 border-border bg-background/80 p-3"
                          >
                            <label
                              htmlFor="sage-intent"
                              className="font-display text-[9px] tracking-[0.14em] text-muted uppercase"
                            >
                              What do you want to learn? Tell Sage in your own words
                            </label>
                            <textarea
                              id="sage-intent"
                              value={intentText}
                              onChange={(e) => setIntentText(e.target.value)}
                              rows={2}
                              maxLength={300}
                              placeholder="e.g. I want to speak Hindi confidently for job interviews…"
                              className="w-full resize-none border-2 border-border bg-background px-2.5 py-2 font-mono text-[14px] leading-relaxed text-foreground placeholder:text-muted/60 focus:border-primary focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!intentText.trim() || intentBusy}
                              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 self-end border-2 border-primary bg-primary px-3 font-display text-[10px] tracking-wide text-primary-foreground uppercase pixel-shadow-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-40"
                            >
                              {intentBusy ? 'Thinking…' : 'Tell Sage'}
                              <ArrowRight className="size-3.5" aria-hidden="true" />
                            </button>
                            {intentError && (
                              <p className="text-[12px] leading-relaxed text-destructive">{intentError}</p>
                            )}
                          </form>
                          <p className="text-center font-display text-[8px] tracking-[0.14em] text-muted/80 uppercase">
                            Or pick a domain
                          </p>
                          <div role="group" aria-label="Pick a domain" className="flex flex-col gap-2">
                            {DOMAIN_OPTIONS.map((d) => (
                              <Choice
                                key={d.id}
                                selected={intentDomain === d.id}
                                hint={d.hint}
                                onClick={() => {
                                  resetSession()
                                  setIntentDomain(d.id)
                                }}
                              >
                                <span className="font-display text-[11px] tracking-wide text-foreground uppercase">{d.name}</span>
                                <span className="mt-1 block text-[13px] leading-relaxed text-muted">{d.desc}</span>
                              </Choice>
                            ))}
                          </div>
                        </>
                      )}

                      {intentDomain === 'language' && (
                        <div role="group" aria-label="Pick a language" className="flex flex-col gap-2">
                          <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                            Which language?
                          </p>
                          {LANGUAGE_OPTIONS.map((l) => (
                            <Choice
                              key={l.code}
                              selected={chosenLanguage === l.code}
                              onClick={() => pickLanguage(l.code, l.label)}
                            >
                              {l.label}
                            </Choice>
                          ))}
                        </div>
                      )}

                      {intentDomain && intentDomain !== 'language' && (
                        <div role="group" aria-label="Pick a topic" className="flex flex-col gap-2">
                          <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                            What in {intentDomain.replace('_', ' ')}?
                          </p>
                          {(TOPIC_OPTIONS[intentDomain] ?? []).map((t) => (
                            <Choice
                              key={t.id}
                              selected={chosenTopic === t.id}
                              onClick={() => pickTopic(intentDomain, t.id, t.label)}
                            >
                              {t.label}
                            </Choice>
                          ))}
                        </div>
                      )}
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
                            rememberAnswer(`My starting level is: ${l}.`)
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
                      {goalOptions.map((g) => (
                        <Choice
                          key={g}
                          selected={goal === g}
                          onClick={() => {
                            setGoal(g)
                            rememberAnswer(`A real situation I want to handle: ${g}.`)
                            next()
                          }}
                        >
                          {g}
                        </Choice>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          if (originalProblem.trim()) {
                            rememberAnswer(`My real situation: ${originalProblem.trim()}.`)
                          }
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
                    <div>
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
                      {buildError && (
                        <div className="mt-3" role="alert">
                          <p className="text-sm text-destructive">{buildError}</p>
                          <button type="button" className="mt-2 border-2 border-primary px-3 py-2 text-sm text-primary" onClick={() => setBuildAttempt((attempt) => attempt + 1)}>
                            Try again
                          </button>
                        </div>
                      )}
                    </div>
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
