'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, RotateCcw } from 'lucide-react'
import { Panel, PixelButton, SageFace } from '@/components/kit'
import { DEFAULT_PROFILE, GYM_ROUNDS, INITIAL_DONE_MODULES, MODULE_TEST_XP, PS_ROUNDS, type Profile, type TrackId } from '@/lib/academy-data'
import { GYM_WORLDS, type WorldId } from '@/lib/gym-worlds'
import { Onboarding } from '@/components/onboarding'
import { Curriculum } from '@/components/curriculum'
import { Classroom } from '@/components/classroom'
import { GymMap } from '@/components/gym-map'
import { GymRoundView } from '@/components/gym-round'
import { MathsActivity } from '@/components/maths-activity'
import { CodingActivity } from '@/components/coding-activity'
import { GymSituationView } from '@/components/gym-situation'
import { api, type CurriculumModule, type GymsResponse } from '@/lib/api'
import { buildBackendWorld, clearedGymIds } from '@/lib/gym-adapter'
import { LANGUAGES, getStoredLanguage } from '@/lib/language'
import { isMicrophoneReady, releaseIdleMicrophone, subscribeMicrophoneReady } from '@/lib/voice'

type Screen = 'onboarding' | 'generating' | 'curriculum' | 'classroom' | 'map' | 'gym'

export function AcademyApp({ initialTrack }: { initialTrack?: TrackId } = {}) {
  const [screen, setScreen] = useState<Screen>('onboarding')
  const [switchingTrack, setSwitchingTrack] = useState(false)
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE)
  const [doneModules, setDoneModules] = useState<string[]>(INITIAL_DONE_MODULES)
  const [cleared, setCleared] = useState<Record<WorldId, string[]>>({ kannada: [], maths: [], coding: [], public_speaking: [] })
  const [mapWorld, setMapWorld] = useState<WorldId>('kannada')
  const [activeGymId, setActiveGymId] = useState<string | null>(null)
  const [xp, setXp] = useState(320)
  const [notice, setNotice] = useState<string | null>(null)
  const [micReady, setMicReady] = useState(false)
  const [planBusy, setPlanBusy] = useState(false)
  const planBusyRef = useRef(false)
  const [backendModules, setBackendModules] = useState<CurriculumModule[]>([])
  const [curriculumLoading, setCurriculumLoading] = useState(true)
  const [curriculumError, setCurriculumError] = useState<string | null>(null)
  const [curriculumTopic, setCurriculumTopic] = useState<string | undefined>(undefined)
  const [curriculumGoal, setCurriculumGoal] = useState<string | undefined>(undefined)
  const [gymsData, setGymsData] = useState<GymsResponse | null>(null)
  const [gymsLoading, setGymsLoading] = useState(false)
  const [gymsError, setGymsError] = useState<string | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const unsubscribe = subscribeMicrophoneReady(() => setMicReady(isMicrophoneReady()))
    setMicReady(isMicrophoneReady())
    return () => {
      unsubscribe()
      releaseIdleMicrophone()
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    }
  }, [])

  function flashNotice(text: string) {
    setNotice(text)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 4200)
  }

  function finishOnboarding(next: Profile) {
    setProfile(next)
    setSwitchingTrack(false)
    // Clear any previous curriculum so the learner never sees old modules.
    setBackendModules([])
    setCurriculumTopic(undefined)
    setCurriculumGoal(undefined)
    setGymsData(null)
    // Show the "generating modules" screen while Sage builds the new plan.
    setScreen('generating')
    void generatePlan(next)
  }

  function openTrackPicker() {
    setSwitchingTrack(true)
    setScreen('onboarding')
  }

  async function loadBackendCurriculum() {
    setCurriculumLoading(true)
    setCurriculumError(null)
    try {
      const res = await api.getCurriculum()
      if (res.curriculum && res.modules.length) {
        setBackendModules([...res.modules].sort((a, b) => a.order - b.order))
        setCurriculumTopic(res.curriculum.topic)
        setCurriculumGoal(res.curriculum.goal)
      } else {
        setBackendModules([])
        setCurriculumTopic(undefined)
        setCurriculumGoal(undefined)
      }
    } catch (err) {
      setBackendModules([])
      setCurriculumError(err instanceof Error ? err.message : 'Could not load curriculum.')
    } finally {
      setCurriculumLoading(false)
    }
  }

  async function loadGyms() {
    setGymsLoading(true)
    setGymsError(null)
    try {
      const res = await api.getGyms()
      setGymsData(res)
    } catch (err) {
      setGymsData(null)
      setGymsError(err instanceof Error ? err.message : 'Could not load Gyms.')
    } finally {
      setGymsLoading(false)
    }
  }

  useEffect(() => {
    // Demo mode: wipe any learner data left from a previous page load so a
    // refresh always starts clean and one browser never sees another's data.
    void api
      .resetDemo()
      .catch(() => {
        /* backend offline — nothing to reset */
      })
      .finally(() => {
        void loadBackendCurriculum()
        void loadGyms()
      })
  }, [])

  async function generatePlan(profileOverride?: Profile) {
    // Use a ref so a stale closure can never silently swallow the call.
    if (planBusyRef.current) return
    planBusyRef.current = true
    setPlanBusy(true)
    const activeProfile = profileOverride ?? profile
    try {
      const domain =
        activeProfile.domain ??
        (activeProfile.track === 'maths'
          ? 'mathematics'
          : activeProfile.track === 'coding'
            ? 'coding'
            : activeProfile.track === 'public_speaking'
              ? 'public_speaking'
              : 'language')
      // For the language track, use the learner's chosen language (not a
      // hardcoded 'kannada') so the curriculum matches what they asked for.
      const langCode = activeProfile.targetLanguage ?? getStoredLanguage()
      const langName =
        LANGUAGES.find((l) => l.code === langCode)?.label?.toLowerCase() ?? 'kannada'
      const topic =
        activeProfile.topic ??
        (activeProfile.track === 'kannada'
          ? langName
          : activeProfile.track === 'maths'
            ? 'mathematics'
            : activeProfile.track)
      const res = await api.createPlan({
        domain,
        topic,
        goal: activeProfile.goal,
        original_problem_id: activeProfile.originalProblemId,
        original_problem_description: activeProfile.goal,
        experience_level: activeProfile.level,
        preferred_language: langCode,
        replace_existing: true,
      })
      const modules = typeof res.modules === 'number' ? res.modules : 0
      const gyms = typeof res.gyms === 'number' ? res.gyms : 0
      flashNotice(`Learning plan ready · ${modules} modules · ${gyms} gyms`)
      await Promise.all([loadBackendCurriculum(), loadGyms()])
      // Move from the generating screen to the new curriculum.
      setScreen('curriculum')
    } catch {
      flashNotice('Could not generate plan — is the backend running?')
      // Leave the generating screen so the learner can retry.
      setScreen('curriculum')
    } finally {
      planBusyRef.current = false
      setPlanBusy(false)
    }
  }

  function earnXp(amount: number, note: string) {
    setXp((value) => value + amount)
    flashNotice(`${note} · +${amount} XP`)
  }

  function completeModule() {
    // The module the learner just cleared is the first not-completed backend
    // module (the one the classroom was teaching). Use its real number/name in
    // the toast instead of a hardcoded "Module 04".
    const currentModule = backendModules.find((m) => m.status !== 'completed')
    const moduleNumber = currentModule
      ? String(currentModule.order).padStart(2, '0')
      : '01'
    const moduleLabel = currentModule?.name ?? 'Module'
    setXp((value) => value + MODULE_TEST_XP)
    flashNotice(`Module ${moduleNumber} · ${moduleLabel} cleared · +${MODULE_TEST_XP} XP`)
    // Persist Academy completion in the backend (mastery only — never Gym badges).
    if (currentModule) {
      void api
        .completeModule(currentModule.id, 0.9)
        .then(() => loadBackendCurriculum())
        .catch(() => {
          /* backend offline — local state still reflects completion */
        })
    }
    setScreen('curriculum')
  }

  function openMap(world: WorldId) {
    setMapWorld(world)
    setActiveGymId(null)
    setScreen('map')
  }

  function leaveMap() {
    // All tracks return to the dynamic Curriculum screen.
    setScreen('curriculum')
  }

  function openGymWorldForTrack() {
    if (profile.track === 'maths') openMap('maths')
    else if (profile.track === 'coding') openMap('coding')
    else if (profile.track === 'public_speaking') openMap('public_speaking')
    else openMap('kannada')
  }

  function clearGym(world: WorldId, id: string) {
    const round = GYM_WORLDS[world].rounds[id]
    const already = cleared[world].includes(id)
    if (!already) {
      setCleared((prev) => ({ ...prev, [world]: [...prev[world], id] }))
      if (round) {
        setXp((value) => value + round.xp)
        flashNotice(`${round.title} cleared · +${round.xp} XP`)
      }
    }
    setActiveGymId(null)
    setScreen('map')
  }

  const activeGym = activeGymId ? GYM_ROUNDS[activeGymId] : undefined
  const activePsRound = activeGymId ? PS_ROUNDS[activeGymId] : undefined
  const activeRound = activeGymId ? GYM_WORLDS[mapWorld].rounds[activeGymId] : undefined
  const clearedGyms = cleared[mapWorld]

  // Backend-generated Gym world for the learner's track. When the backend has
  // Gym definitions they are the source of truth; local demo worlds are only
  // used when explicitly in demo mode.
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  const backendWorld = buildBackendWorld(gymsData, mapWorld, {
    name: GYM_WORLDS[mapWorld].name,
    tag: GYM_WORLDS[mapWorld].tag,
    backLabel: GYM_WORLDS[mapWorld].backLabel,
    seed: GYM_WORLDS[mapWorld].seed,
    hint: GYM_WORLDS[mapWorld].hint,
  })
  const activeWorld = backendWorld ?? (demoMode ? GYM_WORLDS[mapWorld] : null)
  const activeBackendGym = activeGymId
    ? gymsData?.gyms.find((g) => g.id === activeGymId) ?? null
    : null
  const activeClearedGyms = backendWorld ? clearedGymIds(gymsData) : cleared[mapWorld]

  // The learner's current module (first not-completed backend module).
  const activeModule =
    backendModules.find((m) => m.status !== 'completed') ?? backendModules[0] ?? null

  return (
    <>
      {screen === 'onboarding' && (
        <Onboarding
          key={switchingTrack ? 'switch-track' : 'new-learner'}
          initial={switchingTrack ? profile : undefined}
          presetTrack={initialTrack}
          startAtTrack={switchingTrack}
          onDone={finishOnboarding}
        />
      )}

      {screen === 'generating' && (
        <div className="flex h-dvh flex-col items-center justify-center gap-5 bg-background bg-dither px-4">
          <div className="flex items-center gap-3">
            <SageFace size="md" />
            <div>
              <p className="font-display text-[11px] tracking-[0.14em] text-primary uppercase">
                Sage is shaping your modules
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Building your curriculum, objectives and Gyms for {profile.goal || 'your goal'}…
              </p>
            </div>
          </div>
          <div className="flex gap-2" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="size-2 animate-blink bg-primary"
                style={{ animationDelay: `${i * 160}ms` }}
              />
            ))}
          </div>
          <p className="font-display text-[9px] tracking-[0.14em] text-muted uppercase">
            This takes a few seconds
          </p>
        </div>
      )}

      {screen === 'curriculum' && (
        <Curriculum
          profile={profile}
          doneModules={doneModules}
          xp={xp}
          clearedGyms={clearedGyms}
          onStartLesson={() => setScreen('classroom')}
          onOpenGymWorld={openGymWorldForTrack}
          onChangeTrack={openTrackPicker}
          onGeneratePlan={() => void generatePlan()}
          planBusy={planBusy}
          backendModules={backendModules}
          loading={curriculumLoading}
          error={curriculumError}
          onRetry={() => void loadBackendCurriculum()}
          onStartModule={() => setScreen('classroom')}
          topic={curriculumTopic}
          goal={curriculumGoal}
        />
      )}

      {screen === 'classroom' && (
        <Classroom
          onExit={() => setScreen('curriculum')}
          onModuleComplete={completeModule}
          moduleId={activeModule?.id ?? null}
          moduleName={activeModule?.name ?? null}
          isLanguageCourse={profile.track === 'kannada'}
        />
      )}

      {screen === 'map' && (
        activeWorld ? (
          <GymMap
            world={activeWorld}
            clearedGyms={activeClearedGyms}
            onEnterGym={(id) => {
              setActiveGymId(id)
              setScreen('gym')
            }}
            onExit={leaveMap}
          />
        ) : (
          <GymMapState
            loading={gymsLoading}
            error={gymsError}
            onRetry={() => void loadGyms()}
            onExit={leaveMap}
          />
        )
      )}

      {screen === 'gym' && activeGymId && (
        activeBackendGym ? (
          <GymSituationView
            gym={activeBackendGym}
            profile={profile}
            onExit={() => {
              setActiveGymId(null)
              setScreen('map')
            }}
            onCleared={(id) => {
              void loadGyms()
              clearGym(mapWorld, id)
            }}
          />
        ) : mapWorld === 'kannada' && activeGym ? (
          <GymRoundView
            gym={activeGym}
            profile={profile}
            onExit={() => {
              setActiveGymId(null)
              setScreen('map')
            }}
            onCleared={(id) => clearGym('kannada', id)}
          />
        ) : mapWorld === 'public_speaking' && activePsRound ? (
          <GymRoundView
            gym={activePsRound}
            profile={profile}
            onExit={() => {
              setActiveGymId(null)
              setScreen('map')
            }}
            onCleared={(id) => clearGym('public_speaking', id)}
          />
        ) : mapWorld === 'maths' && activeRound ? (
          <MathsActivity
            key={`maths-${activeRound.id}`}
            round={activeRound}
            onExit={() => {
              setActiveGymId(null)
              setScreen('map')
            }}
            onCleared={(id) => clearGym('maths', id)}
          />
        ) : mapWorld === 'coding' && activeRound ? (
          <CodingActivity
            key={`coding-${activeRound.id}`}
            round={activeRound}
            onExit={() => {
              setActiveGymId(null)
              setScreen('map')
            }}
            onCleared={(id) => clearGym('coding', id)}
          />
        ) : null
      )}

      {micReady && (
        <div role="status" className="fixed right-3 bottom-3 z-[60] flex items-center gap-2 border-2 border-border-strong bg-surface px-3 py-2 text-xs text-muted pixel-shadow-sm">
          <span>Mic ready for 20 seconds · paused</span>
          <button type="button" onClick={releaseIdleMicrophone} className="text-primary underline">
            Release mic
          </button>
        </div>
      )}

      {notice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4">
          <div
            role="status"
            className="animate-rise flex items-center gap-2 border-2 border-accent bg-surface px-4 py-3 pixel-shadow"
          >
            <Check className="size-4 text-accent" aria-hidden="true" />
            <span className="font-display text-[10px] tracking-[0.1em] text-foreground uppercase">{notice}</span>
          </div>
        </div>
      )}
    </>
  )
}

/** Loading / empty / error state for the Gym Village when no backend world exists. */
function GymMapState({
  loading,
  error,
  onRetry,
  onExit,
}: {
  loading: boolean
  error: string | null
  onRetry: () => void
  onExit: () => void
}) {
  return (
    <div className="flex h-dvh flex-col bg-background bg-dither">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-surface px-3 md:px-5">
        <PixelButton variant="dark" size="sm" onClick={onExit} aria-label="Back">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Back</span>
        </PixelButton>
        <span className="font-display text-[11px] tracking-[0.1em] text-foreground uppercase">Gym Village</span>
      </header>
      <main className="flex flex-1 items-center justify-center px-4">
        <Panel className="w-full max-w-md p-6 text-center">
          {loading ? (
            <>
              <p className="font-display text-[11px] tracking-[0.1em] text-muted uppercase">
                Loading your Gym Village…
              </p>
              <div className="mt-4 flex justify-center gap-2" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-8 animate-pulse border-2 border-border bg-surface-2" />
                ))}
              </div>
            </>
          ) : error ? (
            <>
              <p className="font-display text-[11px] tracking-[0.1em] text-destructive uppercase">
                Could not load the Gym Village
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{error}</p>
              <PixelButton size="sm" className="mt-4" onClick={onRetry}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Try again
              </PixelButton>
            </>
          ) : (
            <>
              <p className="font-display text-[11px] tracking-[0.1em] text-foreground uppercase">
                No Gyms yet
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">
                Sage is still building your Gym Village. Generate your learning plan to unlock it.
              </p>
              <PixelButton size="sm" className="mt-4" onClick={onRetry}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Refresh
              </PixelButton>
            </>
          )}
        </Panel>
      </main>
    </div>
  )
}
