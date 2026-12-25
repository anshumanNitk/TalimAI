import { GYMS, GYM_ROUNDS, MAP_HINT, PS_GYMS, PS_ROUNDS, VILLAGE_MAP, type GymSpot } from '@/lib/academy-data'

export type WorldId = 'kannada' | 'maths' | 'coding' | 'public_speaking'

export type ActivityKey = 'turning-point' | 'equations' | 'roots' | 'build' | 'loops' | 'bugs' | 'trace' | 'ship'

export interface WorldRound extends GymSpot {
  goal: string
  xp: number
  badge: string
  modules?: { id: string; title: string; recall: string }[]
  activity?: ActivityKey
}

export interface GymWorld {
  id: WorldId
  name: string
  tag: string
  backLabel: string
  seed: number
  gymHouseCount: number
  hint: string
  gyms: GymSpot[]
  rounds: Record<string, WorldRound>
}

/* ------------------------------------------------------------------ */
/* Maths Meadow — practice locations for graphs & equations            */
/* ------------------------------------------------------------------ */

const MATHS_GYMS: GymSpot[] = [
  {
    id: 'mg1',
    number: '01',
    title: 'Parabola Hill',
    tagline: 'Hunt the turning point from the equation alone',
    x: 290,
    y: 446,
    roof: '#ffbd4a',
    roofDark: '#d08e24',
    wall: '#eadfc6',
    kind: 'house',
    requires: [],
  },
  {
    id: 'mg2',
    number: '02',
    title: 'The Balance Bench',
    tagline: 'Solve a pair of equations, one move at a time',
    x: 820,
    y: 372,
    roof: '#e86a5c',
    roofDark: '#b04a44',
    wall: '#efe4cf',
    kind: 'house',
    requires: [],
  },
  {
    id: 'mg3',
    number: '03',
    title: 'Root Orchard',
    tagline: 'Read where the curve meets the x-axis',
    x: 580,
    y: 215,
    roof: '#9b7bea',
    roofDark: '#6f55b8',
    wall: '#e6dccb',
    kind: 'house',
    requires: ['mg1', 'mg2'],
  },
  {
    id: 'mm',
    number: '★',
    title: 'The Championship',
    tagline: 'Shape one curve that answers every clue',
    x: 1000,
    y: 205,
    roof: '#6f5bd6',
    roofDark: '#4b3ca3',
    wall: '#bdb6d4',
    kind: 'manor',
    requires: ['mg1', 'mg2', 'mg3'],
  },
]

const MATHS_ROUNDS: Record<string, WorldRound> = {
  mg1: {
    ...MATHS_GYMS[0],
    activity: 'turning-point',
    goal: 'Predict the turning point of three parabolas from their equations — tap the grid where you think the tip sits.',
    xp: 60,
    badge: 'Parabola Hill · Cleared',
  },
  mg2: {
    ...MATHS_GYMS[1],
    activity: 'equations',
    goal: 'Solve x + y = 7 and x − y = 1 step by step. Pick the move, then fill in each number.',
    xp: 60,
    badge: 'Balance Bench · Cleared',
  },
  mg3: {
    ...MATHS_GYMS[2],
    activity: 'roots',
    goal: 'Read three graphs and say where each curve crosses the x-axis — or why it never does.',
    xp: 70,
    badge: 'Root Orchard · Cleared',
  },
  mm: {
    ...MATHS_GYMS[3],
    activity: 'build',
    goal: 'Use a, b and c to shape a curve that opens upward, turns at (1, −4) and crosses the y-axis at (0, −3).',
    xp: 120,
    badge: 'Maths Champion · Cleared',
  },
}

/* ------------------------------------------------------------------ */
/* Code Creek — practice locations for logic & code                    */
/* ------------------------------------------------------------------ */

const CODING_GYMS: GymSpot[] = [
  {
    id: 'cg1',
    number: '01',
    title: 'Loop Foundry',
    tagline: 'Choose the loop that does the job',
    x: 290,
    y: 446,
    roof: '#ffbd4a',
    roofDark: '#d08e24',
    wall: '#eadfc6',
    kind: 'house',
    requires: [],
  },
  {
    id: 'cg2',
    number: '02',
    title: 'Bug Bazaar',
    tagline: 'Spot the one line that breaks the function',
    x: 820,
    y: 372,
    roof: '#e86a5c',
    roofDark: '#b04a44',
    wall: '#efe4cf',
    kind: 'house',
    requires: [],
  },
  {
    id: 'cg3',
    number: '03',
    title: 'Trace Dojo',
    tagline: 'Run the code in your head, then say the output',
    x: 580,
    y: 215,
    roof: '#9b7bea',
    roofDark: '#6f55b8',
    wall: '#e6dccb',
    kind: 'house',
    requires: ['cg1', 'cg2'],
  },
  {
    id: 'cm',
    number: '★',
    title: 'Ship It Hall',
    tagline: 'Write the function cleanly and pass every check',
    x: 1000,
    y: 205,
    roof: '#6f5bd6',
    roofDark: '#4b3ca3',
    wall: '#bdb6d4',
    kind: 'manor',
    requires: ['cg1', 'cg2', 'cg3'],
  },
]

const CODING_ROUNDS: Record<string, WorldRound> = {
  cg1: {
    ...CODING_GYMS[0],
    activity: 'loops',
    goal: 'Pick the missing loop line for three small functions — visit every item, count down, and repeat until zero.',
    xp: 60,
    badge: 'Loop Foundry · Cleared',
  },
  cg2: {
    ...CODING_GYMS[1],
    activity: 'bugs',
    goal: 'Each function below has exactly one broken line. Click the line that breaks it.',
    xp: 60,
    badge: 'Bug Bazaar · Cleared',
  },
  cg3: {
    ...CODING_GYMS[2],
    activity: 'trace',
    goal: 'Read three short programs and type exactly what each one prints.',
    xp: 70,
    badge: 'Trace Dojo · Cleared',
  },
  cm: {
    ...CODING_GYMS[3],
    activity: 'ship',
    goal: 'Write countEvens(numbers) in JavaScript. Loop through the list, count the even numbers, and return the count.',
    xp: 120,
    badge: 'Code Champion · Cleared',
  },
}

/* ------------------------------------------------------------------ */
/* Worlds                                                              */
/* ------------------------------------------------------------------ */

export const GYM_WORLDS: Record<WorldId, GymWorld> = {
  kannada: {
    id: 'kannada',
    name: 'Gym Village',
    tag: 'Seeded world',
    backLabel: 'Academy',
    seed: VILLAGE_MAP.seed,
    gymHouseCount: VILLAGE_MAP.gymHouseCount,
    hint: MAP_HINT,
    gyms: GYMS,
    rounds: GYM_ROUNDS,
  },
  maths: {
    id: 'maths',
    name: 'Maths Meadow',
    tag: 'Practice houses',
    backLabel: 'Studio',
    seed: 918273,
    gymHouseCount: 3,
    hint: 'Move to look around  ·  Hover a house to peek  ·  Click to start the activity',
    gyms: MATHS_GYMS,
    rounds: MATHS_ROUNDS,
  },
  coding: {
    id: 'coding',
    name: 'Code Creek',
    tag: 'Practice houses',
    backLabel: 'Studio',
    seed: 338811,
    gymHouseCount: 3,
    hint: 'Move to look around  ·  Hover a house to peek  ·  Click to start the activity',
    gyms: CODING_GYMS,
    rounds: CODING_ROUNDS,
  },
  public_speaking: {
    id: 'public_speaking',
    name: 'Speaker\'s Square',
    tag: 'Practice houses',
    backLabel: 'Academy',
    seed: 551207,
    gymHouseCount: 3,
    hint: 'Move to look around  ·  Hover a house to peek  ·  Click to start the activity',
    gyms: PS_GYMS,
    rounds: PS_ROUNDS,
  },
}
