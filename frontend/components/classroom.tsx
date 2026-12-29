'use client'

import { useEffect, useRef, useState } from 'react'
import { BookOpen, Mic, Pause, Play, SendHorizontal, SkipForward, X } from 'lucide-react'
import {
  ORDERING_FOOD_LESSON,
  SAGE_ASK_REPLIES,
  type BoardBlock,
  type LessonSegment,
} from '@/lib/academy-data'
import { Equalizer, PixelButton, SageFace } from '@/components/kit'
import { MathTool } from '@/components/math-tool'
import { ModuleTest } from '@/components/module-test'
import { LanguageSelect } from '@/components/language-select'
import { api } from '@/lib/api'
import { getStoredLanguage } from '@/lib/language'
import { playAudio, startLiveVoice, streamSpeak, type LiveVoice } from '@/lib/voice'
import { cn } from '@/lib/utils'

const TYPE_TICK_MS = 22

function requestsLanguageAccessibilityRefresh(query: string): boolean {
  const text = query.toLowerCase()
  return (
    /(transliterat|roman(?:i[sz]e|ization)?|latin script)/.test(text) ||
    /(?:don't|do not|can't|cannot|unable to).{0,36}(?:read|understand|know).{0,36}(?:language|script)/.test(text) ||
    /(?:explain|write|speak).{0,28}english/.test(text)
  )
}

function blockCost(block: BoardBlock): number {
  switch (block.kind) {
    case 'kicker':
    case 'title':
    case 'note':
    case 'rule':
    case 'eq':
    case 'code':
      return block.text.length
    case 'phrase':
      return block.kn.length + block.roman.length + block.en.length
    case 'bullets':
      return block.items.reduce((total, item) => total + item.length, 0)
    case 'facts':
      return block.items.reduce((total, item) => total + item.label.length + item.value.length, 0)
    case 'formula':
      return block.items.length * 8 + block.result.length + block.resultRoman.length
  }
}

function segmentCost(segment: LessonSegment): number {
  return segment.blocks.reduce((total, block) => total + blockCost(block), 0)
}

function Caret() {
  return <span aria-hidden="true" className="ml-1 inline-block h-[0.82em] w-2.5 translate-y-[0.06em] animate-blink bg-primary" />
}

function BoardLine({ block, revealed }: { block: BoardBlock; revealed: number }) {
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
      <h2 className="text-balance font-display text-[26px] leading-[1.35] text-chalk md:text-[42px]">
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

  if (block.kind === 'phrase') {
    const knShown = block.kn.slice(0, revealed)
    const afterKn = Math.max(0, revealed - block.kn.length)
    const romanShown = block.roman.slice(0, afterKn)
    const afterRoman = Math.max(0, afterKn - block.roman.length)
    const enShown = block.en.slice(0, afterRoman)
    const typingKn = revealed < block.kn.length
    const typingRoman = revealed >= block.kn.length && afterKn < block.roman.length
    const typingEn = revealed >= block.kn.length + block.roman.length

    return (
      <div>
        <p className="font-kannada text-[32px] leading-snug font-semibold text-accent md:text-[52px]">
          {knShown}
          {typingKn && <Caret />}
        </p>
        <div className="mt-2 h-1 w-full max-w-lg bg-accent/20" aria-hidden="true">
          <div
            className="h-full bg-accent"
            style={{ width: `${Math.min(100, (revealed / block.kn.length) * 100)}%` }}
          />
        </div>
        <p className="mt-3 text-lg leading-relaxed text-chalk md:text-xl">
          {romanShown}
          {typingRoman && <Caret />}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted md:text-base">
          {enShown}
          {typingEn && !typingRoman && afterRoman > 0 && <Caret />}
        </p>
      </div>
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

  if (block.kind === 'facts') {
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

  // formula
  if (block.kind !== 'formula') return null
  const itemCost = 8
  const resultStart = block.items.length * itemCost
  const romanStart = resultStart + block.result.length
  const resultShown = block.result.slice(0, Math.max(0, revealed - resultStart))
  const resultRomanShown = block.resultRoman.slice(0, Math.max(0, revealed - romanStart))

  return (
    <div>
      <div className="flex flex-wrap items-stretch gap-2 md:gap-2.5">
        {block.items.map((item, i) => {
          if (revealed < (i + 1) * itemCost) return null
          return (
            <div key={item.roman} className="flex items-stretch gap-2 md:gap-2.5">
              {i > 0 && (
                <span className="self-center font-display text-sm text-primary" aria-hidden="true">
                  +
                </span>
              )}
              <div className="animate-pop border-2 border-border-strong bg-surface px-3 py-2 text-center">
                <p className="font-kannada text-xl leading-none text-chalk md:text-2xl">{item.kn}</p>
                <p className="mt-1.5 text-[11px] text-accent">{item.roman}</p>
                <p className="text-[11px] text-muted">{item.en}</p>
              </div>
            </div>
          )
        })}
      </div>
      {revealed > resultStart && (
        <div className="mt-4">
          <p className="font-kannada text-2xl leading-snug font-semibold text-primary md:text-4xl">
            {resultShown}
            {revealed < romanStart && <Caret />}
          </p>
          <p className="mt-1.5 text-base leading-relaxed text-chalk md:text-lg">
            {resultRomanShown}
            {revealed >= romanStart && revealed < cost && <Caret />}
          </p>
        </div>
      )}
    </div>
  )
}

function Board({ segment, chars }: { segment: LessonSegment; chars: number }) {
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

interface ClassroomProps {
  onExit: () => void
  onModuleComplete: () => void | Promise<void>
  /** Backend module id to generate the lesson for. */
  moduleId?: string | null
  /** Backend module name (fallback when no id). */
  moduleName?: string | null
  /** Language courses teach phrases in the target language but narrate in English. */
  isLanguageCourse?: boolean
}

export function Classroom({
  onExit,
  onModuleComplete,
  moduleId,
  moduleName,
  isLanguageCourse = false,
}: ClassroomProps) {
  const [lesson, setLesson] = useState<LessonSegment[]>(ORDERING_FOOD_LESSON)
  const [lessonTitle, setLessonTitle] = useState('Ordering food politely')
  const [lessonLoading, setLessonLoading] = useState(true)
  const [phase, setPhase] = useState<'lesson' | 'test'>('lesson')
  const [pos, setPos] = useState({ seg: 0, chars: 0 })
  const [manualPaused, setManualPaused] = useState(false)
  const [askPaused, setAskPaused] = useState(false)
  const [askText, setAskText] = useState('')
  const [askReply, setAskReply] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [audioReady, setAudioReady] = useState(false)
  const [audioDone, setAudioDone] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [notes, setNotes] = useState<string | null>(null)
  const [notesBusy, setNotesBusy] = useState(false)
  const [noteListening, setNoteListening] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [lessonRevision, setLessonRevision] = useState(0)
  const [lessonAdaptation, setLessonAdaptation] = useState<string | null>(null)
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recorderRef = useRef<LiveVoice | null>(null)
  const noteRecorderRef = useRef<LiveVoice | null>(null)
  const voiceAbortRef = useRef<AbortController | null>(null)
  const noteAbortRef = useRef<AbortController | null>(null)
  const sessionIdRef = useRef(`classroom-${Math.random().toString(36).slice(2, 10)}`)
  const stopAudioRef = useRef<(() => void) | null>(null)
  const spokenSegRef = useRef<number>(-1)
  // Full lesson conversation (Sage's lines + learner questions) for notes.
  const transcriptRef = useRef<{ role: string; text: string }[]>([])

  const segment = lesson[pos.seg]
  const total = segmentCost(segment)
  const chars = Math.min(pos.chars, total)
  const typedDone = chars >= total
  const isLast = pos.seg === lesson.length - 1
  const paused = manualPaused || askPaused
  const speaking = phase === 'lesson' && !paused && !typedDone
  const narrationLanguage = isLanguageCourse ? 'en-IN' : getStoredLanguage()

  // Load a generated lesson for the learner's current module.
  useEffect(() => {
    let cancelled = false
    setLessonLoading(true)
    void (async () => {
      try {
        const res = await api.generateLesson({
          module_id: moduleId ?? null,
          module_name: moduleName ?? null,
          // This remains the target language for phrase blocks. Narration is
          // deliberately controlled separately below.
          language: getStoredLanguage(),
          adaptation: lessonAdaptation,
        })
        if (cancelled || !res.segments?.length) return
        const mapped: LessonSegment[] = res.segments.map((s, i) => ({
          id: `gen-${i}`,
          sage: s.sage,
          holdMs: 2200,
          blocks: s.blocks.map((b) => {
            if (b.kind === 'bullets') {
              // Bullets should be strings; coerce any object items to readable text.
              const items = (b.items ?? []).map((it) => {
                if (it && typeof it === 'object') {
                  const rec = it as { label?: unknown; value?: unknown; text?: unknown }
                  if (rec.label !== undefined || rec.value !== undefined) {
                    return `${String(rec.label ?? '')}: ${String(rec.value ?? '')}`.trim()
                  }
                  if (rec.text !== undefined) return String(rec.text)
                  return JSON.stringify(it)
                }
                return String(it)
              })
              return { kind: 'bullets', items } as BoardBlock
            }
            if (b.kind === 'facts') {
              // Facts arrive as {label, value} objects — keep them structured.
              const facts = (b.items ?? []).map((it) => {
                if (it && typeof it === 'object') {
                  const rec = it as { label?: unknown; value?: unknown }
                  return {
                    label: String(rec.label ?? ''),
                    value: String(rec.value ?? ''),
                  }
                }
                return { label: '', value: String(it) }
              })
              return { kind: 'facts', items: facts } as BoardBlock
            }
            if (b.kind === 'phrase') {
              // The API guarantees romanization, but keep the UI defensive so
              // native script is never silently rendered as an empty block.
              const rec = b as { kn?: unknown; roman?: unknown; en?: unknown; text?: unknown }
              return {
                kind: 'phrase',
                kn: String(rec.kn ?? rec.text ?? ''),
                roman: String(rec.roman ?? ''),
                en: String(rec.en ?? ''),
              } as BoardBlock
            }
            return { kind: b.kind, text: b.text ?? '' } as BoardBlock
          }),
        }))
        setLesson(mapped)
        setLessonTitle(res.title || 'Live lesson')
        setPos({ seg: 0, chars: 0 })
        spokenSegRef.current = -1
      } catch {
        /* backend offline — keep the local demo lesson */
      } finally {
        if (!cancelled) setLessonLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [moduleId, moduleName, lessonRevision, lessonAdaptation])

  // Speak Sage's line for the current segment via Bulbul TTS.
  // Streaming is the default path; complete-file TTS is the fallback.
  // Text reveal waits for the audio so speech and board stay in sync.
  useEffect(() => {
    if (phase !== 'lesson' || paused || lessonLoading) return
    if (spokenSegRef.current === pos.seg) return
    spokenSegRef.current = pos.seg
    // The board begins revealing with the first audible speech chunk.
    setAudioReady(false)
    setAudioDone(false)
    // Record Sage's line in the lesson transcript for note-taking.
    transcriptRef.current.push({ role: 'sage', text: segment.sage })
    let cancelled = false
    let fellBack = false

    const fallback = async () => {
      if (cancelled || fellBack) return
      fellBack = true
      try {
        const res = await api.speak(segment.sage, narrationLanguage)
        if (cancelled || !res.audio_ref) {
          setAudioReady(true)
          setAudioDone(true)
          return
        }
        stopAudioRef.current = playAudio(api.audioUrl(res.audio_ref), () => {
          setAudioDone(true)
        }, () => setAudioReady(true))
      } catch {
        /* TTS unavailable — text still shows */
        setAudioReady(true)
        setAudioDone(true)
      }
    }

    // Safety net: only fires if audio never starts (e.g. a silent hang), so a
    // long explanation that is still being spoken is never skipped.
    let stallTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (!cancelled) {
        setAudioReady(true)
        setAudioDone(true)
      }
    }, 15000)

    const handle = streamSpeak({
      text: segment.sage,
      languageCode: narrationLanguage,
      onPlaybackStart: () => {
        setAudioReady(true)
        // Audio is actually playing — cancel the "never started" safety net so
        // a long explanation is never cut off mid-sentence.
        if (stallTimer) {
          clearTimeout(stallTimer)
          stallTimer = null
        }
      },
      onDone: () => {
        if (!cancelled) setAudioDone(true)
      },
      onError: () => {
        void fallback()
      },
    })
    stopAudioRef.current = () => handle.stop()

    return () => {
      cancelled = true
      if (stallTimer) clearTimeout(stallTimer)
      handle.stop()
    }
  }, [phase, paused, pos.seg, segment.sage, lessonLoading, narrationLanguage])

  // Stop audio on unmount.
  useEffect(() => {
    return () => {
      stopAudioRef.current?.()
      voiceAbortRef.current?.abort()
      noteAbortRef.current?.abort()
      recorderRef.current?.cancel()
      noteRecorderRef.current?.cancel()
    }
  }, [])

  // type the current segment (only once the audio for this segment is ready)
  useEffect(() => {
    if (phase !== 'lesson' || paused || typedDone || !audioReady) return
    // Longer boards type faster so rich content appears promptly instead of
    // crawling character by character.
    const tick = total > 700 ? 8 : total > 400 ? 12 : TYPE_TICK_MS
    const id = setTimeout(() => {
      setPos((p) => ({ ...p, chars: p.chars + 1 }))
    }, tick)
    return () => clearTimeout(id)
  }, [phase, paused, typedDone, pos.seg, pos.chars, audioReady, total])

  // Move to the next slide as soon as Sage finishes speaking — no artificial wait.
  useEffect(() => {
    if (phase !== 'lesson' || paused || !typedDone || isLast || !audioDone) return
    setPos((p) => ({ seg: Math.min(lesson.length - 1, p.seg + 1), chars: 0 }))
  }, [phase, paused, typedDone, isLast, pos.seg, lesson.length, audioDone])

  useEffect(() => {
    return () => {
      if (voiceTimer.current) clearTimeout(voiceTimer.current)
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
    stopAudioRef.current?.()
    stopAudioRef.current = null
    setAudioReady(false)
    setAudioDone(false)
    setPos((p) => ({ seg: Math.min(lesson.length - 1, p.seg + 1), chars: 0 }))
  }

  async function submitAsk(rawQuery?: string) {
    const query = (rawQuery ?? askText).trim()
    if (!query) return
    setAskText('')
    setListening(false)
    if (voiceTimer.current) clearTimeout(voiceTimer.current)
    // Pause the lecture and stop Sage's current audio while answering the doubt.
    stopAudioRef.current?.()
    stopAudioRef.current = null
    transcriptRef.current.push({ role: 'learner', text: query })

    // A request to make a language lesson readable changes the lesson itself,
    // rather than being answered in the transient doubt panel.
    if (isLanguageCourse && requestsLanguageAccessibilityRefresh(query)) {
      setAskReply(null)
      setAskPaused(false)
      setManualPaused(false)
      setAudioReady(false)
      setAudioDone(false)
      setLessonLoading(true)
      setLessonAdaptation(query)
      setLessonRevision((revision) => revision + 1)
      return
    }

    setAskPaused(true)

    let answer: string | null = null
    let displayAnswer: string | null = null
    // Ask the real Teacher agent first; fall back to the local reply if offline.
    try {
      const res = await api.teacherTurn({
        session_id: sessionIdRef.current,
        message: query,
        language: narrationLanguage,
        stage: 'academy',
      })
      if (res.text) {
        answer = res.text
        displayAnswer = res.display_text || res.text
      }
    } catch {
      /* backend offline — use the local reply below */
    }
    if (!answer) {
      const match = SAGE_ASK_REPLIES.find((r) => r.match.test(query))
      answer =
        match?.text ??
        "Good question. In this lesson the rule is simple: thing first, kodi last. Try 'ondu chahā kodi' next."
    }
    setAskReply(displayAnswer || answer)

    // Speak the answer aloud (streaming TTS, complete-file fallback).
    const handle = streamSpeak({
      text: answer,
      languageCode: narrationLanguage,
      onError: () => {
        void api
          .speak(answer as string, narrationLanguage)
          .then((spoken) => {
            if (spoken.audio_ref) stopAudioRef.current = playAudio(api.audioUrl(spoken.audio_ref))
          })
          .catch(() => {
            /* TTS unavailable — text answer still shows */
          })
      },
    })
    stopAudioRef.current = () => handle.stop()
  }

  function resumeLesson() {
    stopAudioRef.current?.()
    stopAudioRef.current = null
    setAskReply(null)
    setAskPaused(false)
    setManualPaused(false)
    setAudioReady(false)
    setAudioDone(false)
    // Re-speak the current segment when the lecture resumes.
    spokenSegRef.current = -1
  }

  /** Build and persist study notes from the full lesson conversation. */
  async function saveNotes() {
    if (notesBusy) return
    setNotesBusy(true)
    try {
      const transcript = [...transcriptRef.current]
      if (noteText.trim()) transcript.push({ role: 'learner', text: noteText.trim() })
      const res = await api.lessonNotes({
        session_id: sessionIdRef.current,
        module_id: moduleId ?? null,
        module_name: moduleName ?? null,
        lesson_title: lessonTitle,
        transcript,
        language_code: getStoredLanguage(),
      })
      setNotes(res.notes)
    } catch {
      // Fall back to a local rendering so notes are still available.
      const local = transcriptRef.current
        .map((t) => `${t.role === 'sage' ? 'Sage' : 'Learner'}: ${t.text}`)
        .join('\n')
      setNotes(local || 'No notes yet.')
    } finally {
      setNotesBusy(false)
    }
  }

  /** Dictate a note with Sarvam Dictate (voice → clean text). */
  async function toggleNoteVoice() {
    if (noteListening) {
      noteRecorderRef.current?.stop()
      return
    }
    if (voiceBusy) return
    setVoiceBusy(true)
    const previous = noteText.trim()
    const update = (text: string) => setNoteText([previous, text].filter(Boolean).join(' '))
    const controller = new AbortController()
    noteAbortRef.current = controller
    try {
      noteRecorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: narrationLanguage,
        onCapturing: () => setNoteListening(true),
        onPartial: update,
        onProcessing: () => { setNoteListening(false); setVoiceBusy(true) },
        onFinal: (text) => { update(text); noteRecorderRef.current = null; setNoteListening(false); setVoiceBusy(false) },
        onError: (message) => { setVoiceError(message); noteRecorderRef.current = null; setNoteListening(false); setVoiceBusy(false) },
      })
      setNoteListening(true)
    } catch {
      setNoteListening(false)
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  async function toggleVoice() {
    if (voiceBusy) return
    if (listening) {
      recorderRef.current?.stop()
      return
    }
    setVoiceBusy(true)
    setVoiceError(null)
    stopAudioRef.current?.()
    setManualPaused(true)
    const controller = new AbortController()
    voiceAbortRef.current = controller
    try {
      recorderRef.current = await startLiveVoice({
        signal: controller.signal,
        languageCode: narrationLanguage,
        onCapturing: () => setListening(true),
        onPartial: setAskText,
        onProcessing: () => { setListening(false); setVoiceBusy(true) },
        onFinal: (text) => {
          recorderRef.current = null
          setListening(false)
          setVoiceBusy(false)
          if (text.trim()) void submitAsk(text)
          else setVoiceError('I could not hear that. Please try again.')
        },
        onError: (message) => { recorderRef.current = null; setListening(false); setVoiceBusy(false); setVoiceError(message) },
      })
      setListening(true)
    } catch {
      setListening(false)
      setVoiceError('Could not start the microphone. Check permission and try again.')
    } finally {
      setVoiceBusy(false)
    }
  }

  if (phase === 'test') {
    return (
      <ModuleTest
        onExit={onExit}
        onComplete={onModuleComplete}
        onReviewLesson={() => {
          setPhase('lesson')
          setPos({ seg: 0, chars: 0 })
          setManualPaused(false)
          setAskPaused(false)
          setAskReply(null)
        }}
        moduleId={moduleId}
        moduleName={moduleName}
      />
    )
  }

  if (lessonLoading) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-screen px-4">
        <SageFace size="md" />
        <p className="font-display text-[11px] tracking-[0.14em] text-chalk uppercase">
          Sage is preparing your lesson…
        </p>
        <div className="flex gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-2 animate-blink bg-primary"
              style={{ animationDelay: `${i * 160}ms` }}
            />
          ))}
        </div>
        <PixelButton variant="ghost" size="sm" onClick={onExit}>
          <X className="size-3.5" aria-hidden="true" />
          Exit
        </PixelButton>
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
            {lessonLoading ? 'Preparing lesson…' : lessonTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2 md:gap-3">
          <LanguageSelect className="hidden sm:inline-flex" />
          <span className="hidden items-center gap-1 md:flex" aria-hidden="true">
            {lesson.map((s, i) => (
              <span
                key={s.id}
                className={cn(
                  'h-2.5 w-4',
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
            onClick={() => {
              setNotesOpen((v) => !v)
              if (!notes) void saveNotes()
            }}
            aria-label="Lesson notes"
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Notes</span>
          </PixelButton>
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
        <div
          className="h-full overflow-y-auto px-5 pt-6 pb-72 md:px-12 md:pt-8 md:pb-64 lg:px-16"
          aria-label="Lesson board"
        >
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
                  <p className="text-sm leading-relaxed text-chalk/75">
                    Lesson complete. The test has 3 questions and a 2:00 timer that starts by itself — nothing to press.
                  </p>
                  <PixelButton size="lg" onClick={() => setPhase('test')}>
                    <Play className="size-3.5" aria-hidden="true" />
                    Start module test
                  </PixelButton>
                </div>
              )}
            </div>

            {segment.tool === 'math' && (
              <div className="w-full shrink-0 lg:w-[300px]">
                <MathTool />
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
                <div
                  role="status"
                  className="animate-rise mb-2 border-2 border-primary bg-surface p-3 pixel-shadow-sm"
                >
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
                <label htmlFor="ask-sage" className="sr-only">
                  Ask Sage a question
                </label>
                <input
                  id="ask-sage"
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
                  title="Voice input · Kannada (kn-IN)"
                  className={cn(
                    'flex size-9 shrink-0 cursor-pointer items-center justify-center border-2 transition-colors',
                    listening
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-border-strong bg-background text-foreground hover:border-accent hover:text-accent',
                  )}
                >
                  {listening ? <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" /> : <Mic className="size-4" aria-hidden="true" />}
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
                Type or speak · Voice by Sarvam AI · kn-IN
              </p>
            </div>
          </div>
        </div>

        {/* Lesson notes panel */}
        {notesOpen && (
          <>
            <button
              type="button"
              aria-label="Close notes"
              onClick={() => setNotesOpen(false)}
              className="absolute inset-0 z-30 cursor-default bg-screen/55"
            />
            <aside
              className="animate-rise pixel-shadow-lg absolute inset-y-0 right-0 z-40 flex w-[min(24rem,94vw)] flex-col border-l-2 border-primary bg-surface/95 backdrop-blur-sm"
              aria-label="Lesson notes"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <SageFace size="sm" className="size-8" />
                  <span className="font-display text-[10px] tracking-[0.14em] text-primary uppercase">
                    Lesson notes
                  </span>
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

              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                <div>
                  <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                    Everything from this lesson
                  </p>
                  {notesBusy ? (
                    <p className="mt-2 text-[13px] text-muted">Writing your notes…</p>
                  ) : notes ? (
                    <pre className="mt-2 max-h-64 overflow-y-auto border-2 border-border bg-background p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-foreground">
                      {notes}
                    </pre>
                  ) : (
                    <p className="mt-2 text-[13px] text-muted">No notes yet.</p>
                  )}
                </div>

                <div className="border-t-2 border-dashed border-border pt-3">
                  <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
                    Add a note (type or dictate)
                  </p>
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    rows={3}
                    placeholder="Type a note, or tap the mic to dictate…"
                    className="mt-2 w-full resize-none border-2 border-border bg-background px-2.5 py-2 font-mono text-[13px] leading-relaxed text-foreground placeholder:text-muted/60 focus:border-primary focus:outline-none"
                  />
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleNoteVoice()}
                      disabled={voiceBusy}
                      aria-label={noteListening ? 'Stop dictation' : 'Dictate a note'}
                      aria-pressed={noteListening}
                      className={cn(
                        'flex h-9 cursor-pointer items-center gap-1.5 border-2 px-2.5 font-display text-[9px] tracking-[0.1em] uppercase transition-colors',
                        noteListening
                          ? 'border-accent bg-accent text-accent-foreground'
                          : 'border-border-strong bg-background text-foreground hover:border-accent hover:text-accent',
                      )}
                    >
                      {noteListening ? (
                        <Equalizer active bars={4} barClassName="bg-accent-foreground" className="h-3.5" />
                      ) : (
                        <Mic className="size-3.5" aria-hidden="true" />
                      )}
                      {noteListening ? 'Listening…' : 'Dictate'}
                    </button>
                    <PixelButton size="sm" onClick={() => void saveNotes()} disabled={notesBusy}>
                      Save notes
                    </PixelButton>
                  </div>
                  {(voiceBusy || noteListening || voiceError) && <p role="status" className="mt-2 text-xs text-muted">{voiceError || (noteListening ? 'Listening — stop speaking when finished.' : 'Connecting or processing…')}</p>}
                </div>
              </div>
            </aside>
          </>
        )}
      </main>
    </div>
  )
}
