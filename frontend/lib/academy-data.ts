export type TrackId = 'kannada' | 'maths' | 'coding'

export interface Profile {
  name: string
  avatar: string
  level: string
  goal: string
  track: TrackId
}

export const AVATARS = [
  { id: 'a1', src: '/avatars/avatar-1.webp', label: 'The Explorer' },
  { id: 'a2', src: '/avatars/avatar-2.webp', label: 'The Creator' },
  { id: 'a3', src: '/avatars/avatar-3.webp', label: 'The Adventurer' },
]

export const TRACKS: { id: TrackId; name: string; tag: string; desc: string }[] = [
  {
    id: 'kannada',
    name: 'Kannada',
    tag: 'Spoken · kn-IN',
    desc: 'Order, travel and chat in real situations.',
  },
  {
    id: 'maths',
    name: 'Maths',
    tag: 'Graphs & equations',
    desc: 'Plot quadratics and solve equations step by step.',
  },
  {
    id: 'coding',
    name: 'Coding',
    tag: 'Logic & code',
    desc: 'Write code, run samples and pass a test suite.',
  },
]

export interface TrackMeta {
  subjectLine: string
  buildLines: string[]
  footerNote: string
  levels: string[]
  goals: string[]
}

export const LEVELS = ['Absolute beginner', 'Know a few words', 'Conversational']

export const GOALS = [
  'Order food & ride autos in Kannada',
  'Make small talk with neighbours',
  'Handle a visit to the clinic',
]

export const TRACK_META: Record<TrackId, TrackMeta> = {
  kannada: {
    subjectLine: 'Kannada. My favourite subject. And where are you starting from?',
    buildLines: ['Reading your goal', 'Picking 6 modules from 12', "Tuning Sage's voice for kn-IN"],
    footerNote: 'Voice runs on Sarvam AI · Kannada · kn-IN',
    levels: LEVELS,
    goals: GOALS,
  },
  maths: {
    subjectLine: 'Maths it is — graphs and equations are my favourite puzzle. Where are you starting from?',
    buildLines: ['Reading your goal', 'Chalking up the graph board', 'Warming the equation solver'],
    footerNote: 'Live graph board · quadratics & equations',
    levels: ['Numbers feel shaky', 'Fine with basic algebra', 'Fast with graphs'],
    goals: ['Read a quadratic from its graph', 'Solve two equations step by step', 'Explain a rule in my own words'],
  },
  coding: {
    subjectLine: 'Coding! Good — it is only step-by-step thinking in a stricter voice. Where are you starting from?',
    buildLines: ['Reading your goal', 'Opening the practice editor', 'Loading the four-check test suite'],
    footerNote: 'Practice IDE · Python & JavaScript',
    levels: ['Never written code', 'Tried a tutorial or two', 'Can write loops on my own'],
    goals: ['Write a loop that finds the largest number', 'Debug code by reading it closely', 'Pass a test suite in one submit'],
  },
}

export const DEFAULT_PROFILE: Profile = {
  name: 'Maya',
  avatar: '/avatars/avatar-2.webp',
  level: 'Absolute beginner',
  goal: 'Order food & ride autos in Kannada',
  track: 'kannada',
}

/* ------------------------------------------------------------------ */
/* Curriculum                                                          */
/* ------------------------------------------------------------------ */

export interface ModuleDef {
  id: string
  number: string
  title: string
  summary: string
  lessons: number
  minutes: number
}

export const MODULES: ModuleDef[] = [
  { id: 'm01', number: '01', title: 'First hellos', summary: 'Namaskāra, thanks, yes and no — open any door.', lessons: 3, minutes: 9 },
  { id: 'm02', number: '02', title: 'Numbers & fares', summary: 'Count to 200 and settle an auto fare without switching to English.', lessons: 3, minutes: 11 },
  { id: 'm03', number: '03', title: 'Polite requests', summary: 'Ask for things with kodi and bēku, the way locals do.', lessons: 3, minutes: 10 },
  { id: 'm04', number: '04', title: 'Ordering food', summary: 'Order, tweak and pay at a café in one short pattern.', lessons: 7, minutes: 3 },
  { id: 'm05', number: '05', title: 'Directions & small talk', summary: 'Ask where things are and keep a conversation going.', lessons: 3, minutes: 12 },
  { id: 'm06', number: '06', title: 'Real-life fluency', summary: 'Put every pattern together in a full day out.', lessons: 4, minutes: 15 },
]

export const INITIAL_DONE_MODULES = ['m01', 'm02', 'm03']
export const ACTIVE_MODULE_ID = 'm04'
export const TEST_SECONDS = 120
export const MODULE_TEST_XP = 80

/* ------------------------------------------------------------------ */
/* Live lesson                                                         */
/* ------------------------------------------------------------------ */

export type BoardBlock =
  | { kind: 'kicker' | 'title' | 'note' | 'rule'; text: string }
  | { kind: 'phrase'; kn: string; roman: string; en: string }
  | { kind: 'bullets'; items: string[] }
  | {
      kind: 'formula'
      items: { kn: string; roman: string; en: string }[]
      result: string
      resultRoman: string
    }

export interface LessonSegment {
  id: string
  sage: string
  holdMs: number
  tool?: 'math'
  blocks: BoardBlock[]
}

export const ORDERING_FOOD_LESSON: LessonSegment[] = [
  {
    id: 's1',
    sage: 'Welcome back, Maya. Today we crack the café — one pattern, and you can order anything on the menu.',
    holdMs: 2000,
    blocks: [
      { kind: 'kicker', text: 'MODULE 04 · LIVE LESSON' },
      { kind: 'title', text: 'Ordering food politely' },
      { kind: 'note', text: 'Kannada puts the thing first and the verb last. Watch the board fill up as I talk.' },
    ],
  },
  {
    id: 's2',
    sage: 'Listen closely. Ondu kāfi kodi. The thing comes first — then the polite verb, kodi.',
    holdMs: 2400,
    blocks: [
      { kind: 'kicker', text: 'THE KEY PHRASE' },
      { kind: 'phrase', kn: 'ಒಂದು ಕಾಫಿ ಕೊಡಿ', roman: 'Ondu kāfi kodi', en: 'One coffee, please.' },
      { kind: 'note', text: 'Say it as one breath: on-du · kaa-fi · ko-di.' },
    ],
  },
  {
    id: 's3',
    sage: 'Now swap the thing and keep kodi in place. Ondu chahā kodi — one tea, please.',
    holdMs: 2600,
    blocks: [
      { kind: 'kicker', text: 'THE PATTERN' },
      {
        kind: 'formula',
        items: [
          { kn: 'ಒಂದು', roman: 'ondu', en: 'one' },
          { kn: 'ಛಾ', roman: 'chahā', en: 'tea' },
          { kn: 'ಕೊಡಿ', roman: 'kodi', en: 'please give' },
        ],
        result: 'ಒಂದು ಛಾ ಕೊಡಿ',
        resultRoman: 'Ondu chahā kodi',
      },
      { kind: 'rule', text: 'THING  +  ಕೊಡಿ   →   a polite request' },
    ],
  },
  {
    id: 's4',
    sage: 'Now the bill. One coffee is forty rupees. Two coffees? Three? Watch the maths do the talking.',
    holdMs: 5600,
    tool: 'math',
    blocks: [
      { kind: 'kicker', text: 'THE BILL' },
      { kind: 'title', text: '1 coffee = ₹40' },
      { kind: 'note', text: 'Total = 40 × number of cups. The graph climbs one cup at a time.' },
    ],
  },
  {
    id: 's5',
    sage: 'Three coffees, one hundred and twenty rupees. Say it: mūru kāfi, nūra ippattu rūpāyi.',
    holdMs: 2800,
    blocks: [
      { kind: 'kicker', text: 'SAY THE TOTAL' },
      {
        kind: 'phrase',
        kn: 'ಮೂರು ಕಾಫಿ, ನೂರಾ ಇಪ್ಪತ್ತು ರೂಪಾಯಿ',
        roman: 'Mūru kāfi, nūra ippattu rūpāyi',
        en: 'Three coffees, one hundred and twenty rupees.',
      },
    ],
  },
  {
    id: 's6',
    sage: 'One power phrase before we finish: swalpa means a little, kammi means less. Swalpa kammi kodi.',
    holdMs: 3200,
    blocks: [
      { kind: 'kicker', text: 'POWER PHRASE' },
      { kind: 'phrase', kn: 'ಸ್ವಲ್ಪ ಕಮ್ಮಿ ಕೊಡಿ', roman: 'Swalpa kammi kodi', en: 'Please make it a little less.' },
      {
        kind: 'bullets',
        items: ['ಸ್ವಲ್ಪ · swalpa = a little', 'ಕಮ್ಮಿ · kammi = less', 'Works for sugar, spice and price'],
      },
    ],
  },
  {
    id: 's7',
    sage: "That's the whole café: thing first, kodi last. You are ready to prove it — I'll start the test timer for you.",
    holdMs: 1400,
    blocks: [
      { kind: 'kicker', text: 'THE RULE' },
      { kind: 'title', text: 'Thing + ಕೊಡಿ' },
      { kind: 'rule', text: 'Test next  ·  3 questions  ·  2 minutes on the clock' },
    ],
  },
]

export const SAGE_ASK_SAMPLES = [
  'How do I ask for less sugar?',
  'What does kodi mean?',
  'Can you repeat the coffee phrase?',
]

export const SAGE_ASK_REPLIES: { match: RegExp; text: string }[] = [
  {
    match: /(less|sugar|kammi|spice)/i,
    text: 'For less sugar say: swalpa kammi sākara kodi — please give a little less sugar. Swalpa = a little, kammi = less.',
  },
  {
    match: /(kodi|mean|what does)/i,
    text: 'ಕೊಡಿ (kodi) means "please give". Put it at the very end and any request sounds polite.',
  },
  {
    match: /(coffee|kafi|kāfi|repeat|phrase)/i,
    text: 'Say it slowly: ondu kāfi kodi. One coffee, please. Thing first — ಕೊಡಿ last.',
  },
  {
    match: /(bill|cost|price|rupee|money)/i,
    text: 'For the bill, ask: eshṭu āytu? — how much is it? Then the total is nūra ippattu rūpāyi, 120 rupees.',
  },
]

/* ------------------------------------------------------------------ */
/* Module test                                                         */
/* ------------------------------------------------------------------ */

export type TestQuestion =
  | {
      id: string
      kind: 'choice'
      prompt: string
      helper?: string
      audio?: { kn: string; roman: string }
      options: { label: string; roman?: string }[]
      answer: number
    }
  | {
      id: string
      kind: 'type'
      prompt: string
      blankBefore: string
      blankAfter: string
      answers: string[]
      placeholder: string
      helper?: string
    }

export const ORDERING_FOOD_TEST: TestQuestion[] = [
  {
    id: 'q1',
    kind: 'choice',
    prompt: 'Which line politely orders one coffee?',
    options: [
      { label: 'ಒಂದು ಕಾಫಿ ಕೊಡಿ', roman: 'Ondu kāfi kodi' },
      { label: 'ಕಾಫಿ ಒಂದು ಕುಡಿ', roman: 'Kāfi ondu kudi' },
      { label: 'ಒಂದು ಕಾಫಿ ಬೇಡ', roman: 'Ondu kāfi bēda' },
    ],
    answer: 0,
  },
  {
    id: 'q2',
    kind: 'choice',
    prompt: 'Sage speaks. How many teas did you just order?',
    helper: 'Tap play, listen once, then pick the number.',
    audio: { kn: 'ಎರಡು ಛಾ ಕೊಡಿ', roman: 'Eradu chahā kodi' },
    options: [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }],
    answer: 1,
  },
  {
    id: 'q3',
    kind: 'type',
    prompt: 'Complete the polite line.',
    blankBefore: 'ಸ್ವಲ್ಪ',
    blankAfter: 'ಕೊಡಿ',
    answers: ['ಕಮ್ಮಿ', 'kammi', 'kammī'],
    placeholder: 'Type in Kannada or English letters',
    helper: 'It means "less". Works for sugar, spice and price.',
  },
]

/* ------------------------------------------------------------------ */
/* Gym world                                                           */
/* ------------------------------------------------------------------ */

export interface GymSpot {
  id: string
  number: string
  title: string
  tagline: string
  x: number
  y: number
  roof: string
  roofDark: string
  wall: string
  kind: 'house' | 'manor'
  requires: string[]
}

export interface GymTurn {
  npc: { kn: string; roman: string; en: string }
  chips: string[]
}

export interface GymRound extends GymSpot {
  scene: string
  modules: { id: string; title: string; recall: string }[]
  goal: string
  npc: { name: string; role: string; initial: string; portrait: string }
  timerSeconds: number
  turns: GymTurn[]
  rubric: { label: string; value: number }[]
  grade: string
  feedback: string
  xp: number
  badge: string
}

export const GYMS: GymSpot[] = [
  {
    id: 'g1',
    number: '01',
    title: 'The Auto Stand',
    tagline: 'Get across town, politely',
    x: 290,
    y: 446,
    roof: '#ffbd4a',
    roofDark: '#d08e24',
    wall: '#eadfc6',
    kind: 'house',
    requires: [],
  },
  {
    id: 'g2',
    number: '02',
    title: 'The Darshini',
    tagline: 'Order like a regular',
    x: 820,
    y: 372,
    roof: '#e86a5c',
    roofDark: '#b04a44',
    wall: '#efe4cf',
    kind: 'house',
    requires: [],
  },
  {
    id: 'g3',
    number: '03',
    title: 'The Silk Market',
    tagline: 'Bargain without losing your smile',
    x: 580,
    y: 215,
    roof: '#9b7bea',
    roofDark: '#6f55b8',
    wall: '#e6dccb',
    kind: 'house',
    requires: ['g1', 'g2'],
  },
  {
    id: 'gm',
    number: '★',
    title: 'The Championship',
    tagline: 'One final situation · everything you learned',
    x: 1000,
    y: 205,
    roof: '#6f5bd6',
    roofDark: '#4b3ca3',
    wall: '#bdb6d4',
    kind: 'manor',
    requires: ['g1', 'g2', 'g3'],
  },
]

export const GYM_ROUNDS: Record<string, GymRound> = {
  g1: {
    ...GYMS[0],
    scene: '/scenes/auto-stand.png',
    modules: [
      { id: '01', title: 'First hellos', recall: 'ನಮಸ್ಕಾರ opens every door.' },
      { id: '02', title: 'Numbers & fares', recall: '150 = ನೂರ ಐವತ್ತು.' },
      { id: '03', title: 'Polite requests', recall: 'ಕೊಡಿ at the end softens anything.' },
    ],
    goal: 'Reach Indiranagar — and chat with Ravi on the way.',
    npc: { name: 'Ravi', role: 'Auto driver · Bengaluru', initial: 'R', portrait: '/portraits/ravi.png' },
    timerSeconds: 180,
    turns: [
      {
        npc: { kn: 'ನಮಸ್ಕಾರ! ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?', roman: 'Namaskāra! Ellige hōgabēku?', en: 'Hello! Where do you need to go?' },
        chips: ['ಇಂದಿರಾನಗರಕ್ಕೆ ಹೋಗಬೇಕು', 'ನಮಸ್ಕಾರ, ಇಂದಿರಾನಗರಕ್ಕೆ ಹೋಗಬೇಕು'],
      },
      {
        npc: {
          kn: 'ಇಂದಿರಾನಗರಕ್ಕೆ ನೂರ ಐವತ್ತು ರೂಪಾಯಿ ಆಗುತ್ತೆ.',
          roman: 'Indiranagarige nūra aivattu rūpāyi āgutte.',
          en: 'Indiranagar will be one hundred and fifty rupees.',
        },
        chips: ['ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ', 'ಸರಿ, ನೂರಾ ಇಪ್ಪತ್ತು ಸಾಕು'],
      },
      {
        npc: { kn: 'ನೀವು ಬೆಂಗಳೂರಿಗೆ ಹೊಸಬರಾ?', roman: 'Nīvu Beṅgaḷūrige hosabarā?', en: 'Are you new to Bengaluru?' },
        chips: ['ಹೌದು, ಹೊಸದಾಗಿ ಬಂದಿದ್ದೇನೆ', 'ಇಲ್ಲ, ಎರಡು ವರ್ಷ ಇಲ್ಲೇ ಇದ್ದೇನೆ'],
      },
      {
        npc: { kn: 'ಬಂದ್ವಿ! ಇಲ್ಲೇ ನಿಲ್ಲಿಸಲಾ?', roman: 'Bandvi! Illē nillisalā?', en: 'We are here! Shall I stop here?' },
        chips: ['ಹೌದು, ಧನ್ಯವಾದಗಳು', 'ಸ್ವಲ್ಪ ಮುಂದೆ ನಿಲ್ಲಿಸಿ'],
      },
    ],
    rubric: [
      { label: 'Politeness', value: 92 },
      { label: 'Numbers & fares', value: 78 },
      { label: 'Listening', value: 84 },
      { label: 'Fluency', value: 82 },
    ],
    grade: 'A',
    feedback:
      'You kept ಕೊಡಿ at the end every single time — that is the rule that makes Kannada sound polite. Watch the numbers: ನೂರ ಐವತ್ತು (150) came back shaky on the first try.',
    xp: 150,
    badge: 'Auto Stand · Cleared',
  },
  g2: {
    ...GYMS[1],
    scene: '/scenes/darshini.png',
    modules: [
      { id: '02', title: 'Numbers & fares', recall: 'ಎಂಬತ್ತು = 80.' },
      { id: '03', title: 'Polite requests', recall: 'ಸ್ವಲ್ಪ ಕಮ್ಮಿ ಕೊಡಿ.' },
      { id: '04', title: 'Ordering food', recall: 'ಒಂದು ಕಾಫಿ ಕೊಡಿ.' },
    ],
    goal: 'Order a coffee and idlis, ask for less sugar, and pay.',
    npc: { name: 'Suresh', role: 'Waiter · Darshini', initial: 'S', portrait: '/portraits/suresh.png' },
    timerSeconds: 150,
    turns: [
      {
        npc: { kn: 'ಬನ್ನಿ! ಏನು ಬೇಕು?', roman: 'Banni! Ēnu bēku?', en: 'Come in! What would you like?' },
        chips: ['ಒಂದು ಕಾಫಿ ಕೊಡಿ', 'ಎರಡು ಇಡ್ಲಿ ಕೊಡಿ'],
      },
      {
        npc: { kn: 'ಇನ್ನೇನು ಬೇಕು?', roman: 'Innēnu bēku?', en: 'Anything else?' },
        chips: ['ಸ್ವಲ್ಪ ಕಮ್ಮಿ ಸಕ್ಕರೆ ಕೊಡಿ', 'ಇಷ್ಟೇ, ಧನ್ಯವಾದ'],
      },
      {
        npc: { kn: 'ಒಟ್ಟು ಎಂಬತ್ತು ರೂಪಾಯಿ.', roman: 'Oṭṭu embattu rūpāyi.', en: 'Eighty rupees in total.' },
        chips: ['ಇಲ್ಲಿದೆ, ಧನ್ಯವಾದಗಳು'],
      },
    ],
    rubric: [
      { label: 'Politeness', value: 88 },
      { label: 'Ordering', value: 90 },
      { label: 'Listening', value: 82 },
      { label: 'Numbers', value: 76 },
    ],
    grade: 'A',
    feedback:
      'ಒಂದು ಕಾಫಿ ಕೊಡಿ landed perfectly — ordering is becoming automatic. Numbers above eighty still need a second listen. Replay the bill tool in Module 04 before the next gym.',
    xp: 150,
    badge: 'Darshini · Cleared',
  },
}

/* Seeded procedural village parameters. Change these two values to grow more
   houses or roll a different world — no on-screen controls by design. */
export const VILLAGE_MAP = {
  seed: 472819,
  gymHouseCount: 3,
}

export const MAP_HINT = 'Move to look around  ·  Hover a gym to peek inside  ·  Click to enter'
