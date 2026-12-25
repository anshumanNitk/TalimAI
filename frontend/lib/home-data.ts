import type { TrackId } from '@/lib/academy-data'

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

export const HERO_SCRIPT = [
  "Namaskāra! I'm Sage. Give me five minutes and you'll order coffee in Kannada — tonight.",
  'I teach one small skill live on the board, then drop you into a real auto or a real darshini to prove it.',
  'No forty-hour course. No videos to binge. Learn it, pass the test, use it tomorrow.',
]

export const LOOP_STEPS = [
  {
    number: '01',
    title: 'Sage teaches live',
    body: 'The board fills in as she talks — one pattern at a time.',
  },
  {
    number: '02',
    title: 'You pass the test',
    body: 'Three questions. Two minutes. Nothing hidden.',
  },
  {
    number: '03',
    title: 'You use it out there',
    body: 'Order, bargain and chat in real-life Gyms.',
  },
]

/* ------------------------------------------------------------------ */
/* Ten-second taster                                                   */
/* ------------------------------------------------------------------ */

export const TASTER_ORDER: TrackId[] = ['kannada', 'maths', 'coding', 'public_speaking']

export interface TasterOption {
  text: string
  sub?: string
  script?: boolean
}

export interface TasterQuestion {
  track: TrackId
  label: string
  kicker: string
  prompt: string
  helper?: string
  code?: string
  options: TasterOption[]
  answer: number
  xp: number
  successTitle: string
  correct: string
  nudge: string
}

export const TASTER: Record<TrackId, TasterQuestion> = {
  kannada: {
    track: 'kannada',
    label: 'Kannada',
    kicker: 'Module 04 · Ordering food',
    prompt: 'Which line politely orders one coffee?',
    options: [
      { text: 'ಒಂದು ಕಾಫಿ ಕೊಡಿ', sub: 'Ondu kāfi kodi', script: true },
      { text: 'ಕಾಫಿ ಒಂದು ಕುಡಿ', sub: 'Kāfi ondu kudi', script: true },
      { text: 'ಒಂದು ಕಾಫಿ ಬೇಡ', sub: 'Ondu kāfi bēda', script: true },
    ],
    answer: 0,
    xp: 40,
    successTitle: 'The café, cracked',
    correct:
      'Exactly. Thing first, ಕೊಡಿ last — that one pattern orders anything on the menu. Say it with me: ondu kāfi kodi.',
    nudge:
      'Not that one. ಕೊಡಿ means “please give”, and it always comes last. Look for the line that ends with ಕೊಡಿ.',
  },
  maths: {
    track: 'maths',
    label: 'Maths',
    kicker: 'Module 01 · Graphs & equations',
    prompt: 'Where does the graph of y = x² − 4 cross the x-axis?',
    helper: 'Set y = 0 and solve. The crossing points are the roots.',
    options: [{ text: 'x = 4 and x = −4' }, { text: 'x = 0 and x = −4' }, { text: 'x = −2 and x = 2' }],
    answer: 2,
    xp: 40,
    successTitle: 'Roots, found',
    correct:
      'Yes — x² = 4 gives x = 2 and x = −2. Those are the roots, exactly where the parabola cuts the axis.',
    nudge: 'Try it with y = 0. x² − 4 = 0, so x² = 4. Which two numbers square to 4?',
  },
  coding: {
    track: 'coding',
    label: 'Coding',
    kicker: 'Module 01 · Find the largest number',
    prompt: 'What does this program print?',
    code: `numbers = [4, 9, 2]
largest = numbers[0]
for n in numbers:
    if n > largest:
        largest = n
print(largest)`,
    options: [{ text: '4' }, { text: '9' }, { text: '11' }],
    answer: 1,
    xp: 40,
    successTitle: 'Loop traced',
    correct:
      '9. largest starts at 4, the loop swaps in 9, and 2 never beats it. The print sits outside the loop, so it runs once.',
    nudge: 'Read it line by line. largest starts at 4 → the loop meets 9 → then 2. What is left in largest?',
  },
  public_speaking: {
    track: 'public_speaking',
    label: 'Public Speaking',
    kicker: 'Module 01 · Opening strong',
    prompt: 'You have 30 seconds to open a talk. Which opening is strongest?',
    options: [
      { text: 'Good morning. Today I want to talk about something important that affects all of us.' },
      { text: 'Last month our team lost 20 hours to one repetitive task. Here is how we got them back.' },
      { text: 'First, let me introduce myself and give you some background about my role.' },
    ],
    answer: 1,
    xp: 40,
    successTitle: 'Strong opening',
    correct:
      'Yes — a concrete number and a promise. The audience knows exactly why to listen. Lead with the point, not the preamble.',
    nudge: 'Which opening gives the audience a reason to listen in the first sentence? Look for a concrete fact.',
  },
}

/* ------------------------------------------------------------------ */
/* Inside the academy                                                  */
/* ------------------------------------------------------------------ */

export const KANNADA_BOARD = {
  kicker: 'Module 04 · The key phrase',
  phrase: 'ಒಂದು ಕಾಫಿ ಕೊಡಿ',
  roman: 'Ondu kāfi kodi',
  english: 'One coffee, please.',
  ruleA: 'Thing',
  ruleB: 'ಕೊಡಿ',
  ruleResult: 'anything, politely',
  nextTitle: 'Then: The Darshini',
  nextBody:
    'Sage drops you into a real café to order a coffee, ask for less sugar and pay — while the phrase is still fresh.',
}

export const MATH_PREVIEW_GRAPHS = [
  { label: 'y = x² − 4', a: 1, b: 0, c: -4, note: 'Two roots' },
  { label: 'y = −x² + 4', a: -1, b: 0, c: 4, note: 'Valley flips to hill' },
  { label: 'y = x² − 2x − 3', a: 1, b: -2, c: -3, note: 'Slides right' },
]

/* ------------------------------------------------------------------ */
/* Finale                                                             */
/* ------------------------------------------------------------------ */

export const DASHBOARD_PREVIEW = {
  name: 'Maya',
  avatar: '/avatars/avatar-2.webp',
  track: 'Kannada for real life',
  cleared: '3 of 6 modules cleared',
  nextKicker: "Today's plan from Sage",
  nextLesson: 'Module 04 · Ordering food',
  xp: 320,
  streak: '4d',
  gyms: '0/4',
  progress: 0.5,
}
