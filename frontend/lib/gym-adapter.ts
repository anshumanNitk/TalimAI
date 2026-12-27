/**
 * Adapter: backend Gym definitions → the existing GymWorld / GymSpot shape.
 *
 * The Gym Village map and its procedural village generator consume `GymWorld`.
 * This module maps the backend-generated `GymDefinitionView` list into that
 * shape so the number of buildings, their order, prerequisites and badges all
 * come from the backend curriculum — never from local demo arrays.
 */

import type { GymSpot } from '@/lib/academy-data'
import type { GymDefinitionView, GymsResponse } from '@/lib/api'
import type { GymWorld, WorldRound } from '@/lib/gym-worlds'

const ROOF_PALETTE: { roof: string; roofDark: string; wall: string }[] = [
  { roof: '#ffbd4a', roofDark: '#d08e24', wall: '#eadfc6' },
  { roof: '#e86a5c', roofDark: '#b04a44', wall: '#efe4cf' },
  { roof: '#9b7bea', roofDark: '#6f55b8', wall: '#e6dccb' },
  { roof: '#4a7fd6', roofDark: '#30569c', wall: '#e3e8f2' },
  { roof: '#3c9c8f', roofDark: '#27706a', wall: '#e2efe9' },
]

const MANOR_STYLE = { roof: '#6f5bd6', roofDark: '#4b3ca3', wall: '#bdb6d4' }

function paletteFor(index: number) {
  return ROOF_PALETTE[index % ROOF_PALETTE.length]
}

function positionFor(gym: GymDefinitionView, index: number): { x: number; y: number } {
  const x = typeof gym.map_position?.x === 'number' ? gym.map_position.x : 290 + (index % 3) * 260
  const y = typeof gym.map_position?.y === 'number' ? gym.map_position.y : 446 - Math.floor(index / 3) * 120
  return { x, y }
}

/** Build a GymSpot (map building) from a backend Gym definition. */
export function gymToSpot(gym: GymDefinitionView, index: number): GymSpot {
  const style = paletteFor(index)
  const pos = positionFor(gym, index)
  return {
    id: gym.id,
    number: String(gym.order || index + 1).padStart(2, '0'),
    title: gym.title,
    tagline: gym.description,
    x: pos.x,
    y: pos.y,
    roof: style.roof,
    roofDark: style.roofDark,
    wall: style.wall,
    kind: 'house',
    requires: gym.prerequisite_gym_ids,
  }
}

/** Build a minimal WorldRound so the map knows the building has a round. */
export function gymToRound(gym: GymDefinitionView, index: number): WorldRound {
  const spot = gymToSpot(gym, index)
  const firstSituation = gym.situations[0]
  return {
    ...spot,
    modules: gym.situations.map((s, i) => ({
      id: String(i + 1).padStart(2, '0'),
      title: s.title,
      recall: s.task,
    })),
    goal: firstSituation?.task ?? gym.description,
    xp: 60,
    badge: gym.badge?.name ?? `${gym.title} · Cleared`,
  }
}

/**
 * Build a GymWorld from the backend Gym Village response.
 *
 * Returns `null` when the backend has no Gym definitions — callers must show an
 * empty/loading/error state rather than substituting demo rounds.
 */
export function buildBackendWorld(
  data: GymsResponse | null,
  worldId: GymWorld['id'],
  meta: { name: string; tag: string; backLabel: string; seed: number; hint: string },
): GymWorld | null {
  if (!data || !data.gyms || data.gyms.length === 0) return null

  const sorted = [...data.gyms].sort((a, b) => a.order - b.order)
  const spots: GymSpot[] = sorted.map((gym, i) => gymToSpot(gym, i))
  const rounds: Record<string, WorldRound> = {}
  sorted.forEach((gym, i) => {
    rounds[gym.id] = gymToRound(gym, i)
  })

  // The Championship is a separate building, not an ordinary Gym.
  const championship = data.championship
  if (championship) {
    const manor: GymSpot = {
      id: 'championship',
      number: '★',
      title: 'The Championship',
      tagline:
        championship.situation?.title ??
        'One final situation · everything you learned',
      x: 1000,
      y: 205,
      roof: MANOR_STYLE.roof,
      roofDark: MANOR_STYLE.roofDark,
      wall: MANOR_STYLE.wall,
      kind: 'manor',
      requires: sorted.map((g) => g.id),
    }
    spots.push(manor)
    rounds['championship'] = {
      ...manor,
      modules: [],
      goal: championship.situation?.task ?? manor.tagline,
      xp: 120,
      badge: 'Champion · Cleared',
    }
  }

  return {
    id: worldId,
    name: meta.name,
    tag: meta.tag,
    backLabel: meta.backLabel,
    seed: meta.seed,
    gymHouseCount: sorted.length,
    hint: meta.hint,
    gyms: spots,
    rounds,
  }
}

/** Cleared Gym ids from the backend progress payload. */
export function clearedGymIds(data: GymsResponse | null): string[] {
  if (!data) return []
  return data.gyms.filter((g) => g.cleared).map((g) => g.id)
}
