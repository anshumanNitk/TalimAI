'use client'

import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { DEFAULT_PROFILE, GYM_ROUNDS, INITIAL_DONE_MODULES, MODULE_TEST_XP, PS_ROUNDS, type Profile, type TrackId } from '@/lib/academy-data'
import { GYM_WORLDS, type WorldId } from '@/lib/gym-worlds'
import { Onboarding } from '@/components/onboarding'
import { Curriculum } from '@/components/curriculum'
import { Classroom } from '@/components/classroom'
import { GymMap } from '@/components/gym-map'
import { GymRoundView } from '@/components/gym-round'
import { MathsActivity } from '@/components/maths-activity'
import { CodingActivity } from '@/components/coding-activity'
import { MathsStudio } from '@/components/maths-studio'
import { CodingStudio } from '@/components/coding-studio'
import { SubjectClassroom } from '@/components/subject-classroom'
import { CODING_LESSON, MATHS_LESSON } from '@/lib/subject-lessons'
import { api } from '@/lib/api'

type Screen =
  | 'onboarding'
  | 'curriculum'
  | 'classroom'
  | 'map'
  | 'gym'
  | 'maths'
  | 'mathsStudio'
  | 'coding'
  | 'codingStudio'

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
  const [planBusy, setPlanBusy] = useState(false)
  const [backendModules, setBackendModules] = useState<
    { id: string; name: string; description: string; order: number }[]
  >([])
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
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
    setScreen(
      next.track === 'kannada'
        ? 'curriculum'
        : next.track === 'maths'
          ? 'maths'
          : next.track === 'coding'
            ? 'coding'
            : 'curriculum',
    )
  }

  function openTrackPicker() {
    setSwitchingTrack(true)
    setScreen('onboarding')
  }

  async function loadBackendCurriculum() {
    try {
      const res = await api.getPlan()
      const curriculum = res.curriculum as
        | { modules?: { id: string; name: string; description: string; order: number }[] }
        | null
      if (curriculum?.modules?.length) {
        setBackendModules(
          [...curriculum.modules].sort((a, b) => a.order - b.order),
        )
      }
    } catch {
      /* backend offline — keep local demo modules */
    }
  }

  useEffect(() => {
    void loadBackendCurriculum()
  }, [])

  async function generatePlan() {
    if (planBusy) return
    setPlanBusy(true)
    try {
      const domain =
        profile.track === 'maths'
          ? 'mathematics'
          : profile.track === 'coding'
            ? 'coding'
            : profile.track === 'public_speaking'
              ? 'public_speaking'
              : 'language'
      const topic =
        profile.track === 'kannada'
          ? 'kannada'
          : profile.track === 'maths'
            ? 'mathematics'
            : profile.track
      const res = await api.createPlan({
        domain,
        topic,
        goal: profile.goal,
        original_problem_description: profile.goal,
      })
      const modules = typeof res.modules === 'number' ? res.modules : 0
      const gyms = typeof res.gyms === 'number' ? res.gyms : 0
      flashNotice(`Learning plan ready · ${modules} modules · ${gyms} gyms`)
      await loadBackendCurriculum()
    } catch {
      flashNotice('Could not generate plan — is the backend running?')
    } finally {
      setPlanBusy(false)
    }
  }

  function earnXp(amount: number, note: string) {
    setXp((value) => value + amount)
    flashNotice(`${note} · +${amount} XP`)
  }

  function completeModule() {
    setDoneModules((prev) => (prev.includes('m04') ? prev : [...prev, 'm04']))
    setXp((value) => value + MODULE_TEST_XP)
    flashNotice(`Module 04 cleared · +${MODULE_TEST_XP} XP`)
    setScreen('curriculum')
  }

  function openMap(world: WorldId) {
    setMapWorld(world)
    setActiveGymId(null)
    setScreen('map')
  }

  function leaveMap() {
    if (mapWorld === 'maths') setScreen('mathsStudio')
    else if (mapWorld === 'coding') setScreen('codingStudio')
    else setScreen('curriculum')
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

      {screen === 'curriculum' && (
        <Curriculum
          profile={profile}
          doneModules={doneModules}
          xp={xp}
          clearedGyms={clearedGyms}
          onStartLesson={() => setScreen('classroom')}
          onOpenGymWorld={openGymWorldForTrack}
          onChangeTrack={openTrackPicker}
          onGeneratePlan={generatePlan}
          planBusy={planBusy}
          backendModules={backendModules}
        />
      )}

      {screen === 'classroom' && (
        <Classroom onExit={() => setScreen('curriculum')} onModuleComplete={completeModule} />
      )}

      {screen === 'maths' && (
        <SubjectClassroom
          lesson={MATHS_LESSON}
          onExit={() => setScreen('mathsStudio')}
          onTestFinish={() => {
            flashNotice('Maths module test finished')
            setScreen('mathsStudio')
          }}
          renderTest={() => (
            <MathsStudio
              profile={profile}
              xp={xp}
              onChangeTrack={openTrackPicker}
              onEarnXp={earnXp}
              embedded
            />
          )}
        />
      )}

      {screen === 'mathsStudio' && (
        <MathsStudio
          profile={profile}
          xp={xp}
          onChangeTrack={openTrackPicker}
          onEarnXp={earnXp}
          onStartLesson={() => setScreen('maths')}
          onOpenGymWorld={() => openMap('maths')}
        />
      )}

      {screen === 'coding' && (
        <SubjectClassroom
          lesson={CODING_LESSON}
          onExit={() => setScreen('codingStudio')}
          onTestFinish={() => {
            flashNotice('Coding module test finished')
            setScreen('codingStudio')
          }}
          renderTest={() => (
            <CodingStudio
              profile={profile}
              xp={xp}
              onChangeTrack={openTrackPicker}
              onEarnXp={earnXp}
              embedded
            />
          )}
        />
      )}

      {screen === 'codingStudio' && (
        <CodingStudio
          profile={profile}
          xp={xp}
          onChangeTrack={openTrackPicker}
          onEarnXp={earnXp}
          onStartLesson={() => setScreen('coding')}
          onOpenGymWorld={() => openMap('coding')}
        />
      )}

      {screen === 'map' && (
        <GymMap
          world={GYM_WORLDS[mapWorld]}
          clearedGyms={cleared[mapWorld]}
          onEnterGym={(id) => {
            setActiveGymId(id)
            setScreen('gym')
          }}
          onExit={leaveMap}
        />
      )}

      {screen === 'gym' && activeGymId && (
        mapWorld === 'kannada' && activeGym ? (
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
