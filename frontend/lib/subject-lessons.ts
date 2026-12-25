import type { CodingLanguage } from '@/lib/studio-data'

export type SubjectId = 'maths' | 'coding'

export type SubjectBlock =
  | { kind: 'kicker' | 'title' | 'note' | 'rule' | 'eq' | 'code'; text: string }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'facts'; items: { label: string; value: string }[] }

export type LessonTool =
  | { kind: 'graph'; a: number; b: number; c: number; editable?: boolean; caption?: string }
  | { kind: 'solve'; revealed: number; caption?: string }
  | {
      kind: 'code'
      language: CodingLanguage
      code: string
      focus?: number[]
      output?: string
      outputVisible?: boolean
      caption?: string
    }
  | { kind: 'trace'; columns: string[]; rows: string[][]; caption?: string }

export interface SubjectSegment {
  id: string
  sage: string
  holdMs: number
  tool?: LessonTool
  blocks: SubjectBlock[]
}

export interface SubjectLesson {
  id: SubjectId
  moduleTag: string
  testTitle: string
  testNote: string
  testBlurb: string
  segments: SubjectSegment[]
  askSamples: string[]
  askReplies: { match: RegExp; text: string }[]
  fallbackReply: string
}

export const MATH_SOLUTION = [
  { move: 'Add the two equations to cancel y', result: '3x = 5' },
  { move: 'Divide both sides by 3', result: 'x = 5/3' },
  { move: 'Substitute x into x − y = 1', result: '5/3 − y = 1' },
  { move: 'Subtract 5/3 from both sides', result: 'y = 2/3' },
]

export const MATHS_LESSON: SubjectLesson = {
  id: 'maths',
  moduleTag: 'Module 01 · Graphs & equations',
  testTitle: 'Module 01 test · graphs & equations',
  testNote:
    'The whole maths dashboard is open for the test — shape the graph, predict a turning point, solve the pair of equations, and review your answers in the log.',
  testBlurb:
    'Lesson complete. The test opens the whole maths dashboard — graphs, equations and your answers — so use every tool you need.',
  segments: [
    {
      id: 'm1',
      sage: 'Welcome back. Today we pull apart one idea — the quadratic — until you can read its shape, its turning point and its roots before the curve is even drawn.',
      holdMs: 2200,
      tool: { kind: 'graph', a: 1, b: 0, c: -4, editable: true, caption: 'Drag a, b or c and watch the curve redraw.' },
      blocks: [
        { kind: 'kicker', text: 'MODULE 01 · LIVE LESSON' },
        { kind: 'title', text: 'The shape of a quadratic' },
        { kind: 'eq', text: 'y = ax² + bx + c' },
        { kind: 'note', text: 'Three numbers, one curve. Change any coefficient and the graph answers immediately on the right.' },
      ],
    },
    {
      id: 'm2',
      sage: 'Start with a. Positive a lifts both arms upward into a valley. Negative a flips the whole curve into a hill. Try it as I talk.',
      holdMs: 2600,
      tool: { kind: 'graph', a: 1, b: 0, c: -4, editable: true, caption: 'Set a to −1. The valley becomes a hill.' },
      blocks: [
        { kind: 'kicker', text: 'COEFFICIENT a' },
        { kind: 'eq', text: 'a > 0 opens up  ·  a < 0 opens down' },
        {
          kind: 'bullets',
          items: ['a = 1 → a normal valley', 'a = −1 → flipped into a hill', 'bigger |a| → narrower curve'],
        },
      ],
    },
    {
      id: 'm3',
      sage: 'Now c. When x is zero, every x term disappears and y is simply c. Here c is minus four, so the curve crosses the y-axis below the origin.',
      holdMs: 2800,
      tool: { kind: 'graph', a: 1, b: 0, c: -4, editable: true, caption: 'Slide c and watch the intercept move with it.' },
      blocks: [
        { kind: 'kicker', text: 'COEFFICIENT c' },
        { kind: 'eq', text: 'x = 0  →  y = c' },
        { kind: 'facts', items: [{ label: 'y-intercept', value: '(0, −4)' }] },
      ],
    },
    {
      id: 'm4',
      sage: 'The turning point is the tip of the curve. Its x-coordinate is minus b over 2a. For y equals x squared minus four, b is zero, so the tip sits at (0, −4).',
      holdMs: 3000,
      tool: { kind: 'graph', a: 1, b: 0, c: -4, caption: 'The gold square marks the turning point.' },
      blocks: [
        { kind: 'kicker', text: 'THE TURNING POINT' },
        { kind: 'eq', text: 'x = − b / 2a' },
        {
          kind: 'facts',
          items: [
            { label: 'x', value: '0' },
            { label: 'y', value: '−4' },
            { label: 'turning point', value: '(0, −4)' },
          ],
        },
      ],
    },
    {
      id: 'm5',
      sage: 'Roots are where the curve meets the x-axis — where y is zero. Solve x squared minus four equals zero and you get plus or minus two. Lift c past four and the curve never touches at all.',
      holdMs: 3000,
      tool: { kind: 'graph', a: 1, b: 0, c: -4, editable: true, caption: 'Try c = 5. The roots vanish completely.' },
      blocks: [
        { kind: 'kicker', text: 'THE ROOTS' },
        { kind: 'eq', text: 'x² − 4 = 0  →  x = 2, −2' },
        {
          kind: 'bullets',
          items: ['roots appear where y = 0', 'positive discriminant → two crossings', 'negative discriminant → none'],
        },
      ],
    },
    {
      id: 'm6',
      sage: 'Graphs done. Now a pair of equations: 2x plus y equals 4, and x minus y equals 1. Look at the y terms — plus y and minus y are built to cancel.',
      holdMs: 2600,
      tool: { kind: 'solve', revealed: 0, caption: 'Nothing revealed yet — add the equations first.' },
      blocks: [
        { kind: 'kicker', text: 'PAIR OF EQUATIONS' },
        { kind: 'eq', text: '2x + y = 4' },
        { kind: 'eq', text: 'x − y = 1' },
        { kind: 'note', text: 'One smart move removes a variable completely. Adding the equations does it.' },
      ],
    },
    {
      id: 'm7',
      sage: 'Add them straight down. Plus y and minus y vanish. 2x plus x is 3x, and 4 plus 1 is 5. So 3x equals 5.',
      holdMs: 2800,
      tool: { kind: 'solve', revealed: 1, caption: 'y is gone. One equation, one variable.' },
      blocks: [
        { kind: 'kicker', text: 'STEP 1 · CLEAR y' },
        { kind: 'eq', text: '(2x + x) + (y − y) = 4 + 1' },
        { kind: 'rule', text: '3x = 5' },
      ],
    },
    {
      id: 'm8',
      sage: 'Divide both sides by three. Five over three does not simplify, so keep it as a fraction: x equals five thirds.',
      holdMs: 2800,
      tool: { kind: 'solve', revealed: 2, caption: 'Keep it exact — fractions are better than rounded decimals.' },
      blocks: [
        { kind: 'kicker', text: 'STEP 2 · SOLVE FOR x' },
        { kind: 'eq', text: '3x = 5  →  x = 5/3' },
      ],
    },
    {
      id: 'm9',
      sage: 'Now substitute x back into x minus y equals one. Subtract five thirds from both sides and y is two thirds — and both values check out in the first equation.',
      holdMs: 3000,
      tool: { kind: 'solve', revealed: 4, caption: 'Both steps revealed — check them against the two equations.' },
      blocks: [
        { kind: 'kicker', text: 'STEP 3 · FIND y' },
        { kind: 'eq', text: '5/3 − y = 1  →  y = 2/3' },
        {
          kind: 'facts',
          items: [
            { label: 'x', value: '5/3' },
            { label: 'y', value: '2/3' },
          ],
        },
      ],
    },
    {
      id: 'm10',
      sage: 'That is the whole method. Read the graph from its coefficients, then clear one variable, solve, and substitute back. The board is yours — the full dashboard opens for the test.',
      holdMs: 1400,
      blocks: [
        { kind: 'kicker', text: 'THE RULE' },
        { kind: 'title', text: 'Clear one variable first' },
        {
          kind: 'bullets',
          items: [
            'Graph: a opens, c intercepts, −b/2a turns, roots cut zero',
            'Equations: add to cancel, solve, substitute back',
          ],
        },
        { kind: 'rule', text: 'Test next · whole dashboard · graphs, equations, answers' },
      ],
    },
  ],
  askSamples: [
    'Why does a negative a flip the curve?',
    'How do I find the turning point?',
    'Why did we add the two equations?',
  ],
  askReplies: [
    {
      match: /(flip|upside|down|negative|bowl|hill)/i,
      text: 'The sign of a decides direction. a = 1 opens upward like a valley; a = −1 flips it into a hill. Bigger |a| also makes the curve narrower.',
    },
    {
      match: /(turning|vertex|tip)/i,
      text: 'The turning point sits at x = −b / 2a. Put that x back into the equation to get y. For y = x² − 4 it lands at (0, −4).',
    },
    {
      match: /(root|zero|x-axis|cross|intercept)/i,
      text: 'Roots are where y = 0. Set the equation to zero and solve — x² − 4 = 0 gives x = 2 and x = −2. And c itself is the y-intercept, at (0, c).',
    },
    {
      match: /(equation|add|eliminate|cancel|pair|substitute)/i,
      text: 'Add the two equations: +y and −y cancel, leaving 3x = 5. Divide to get x = 5/3, then substitute back into x − y = 1 to get y = 2/3.',
    },
  ],
  fallbackReply:
    'Stay with the step on the board. One move at a time — ask me about a, c, the turning point, the roots or the pair of equations.',
}

export const CODING_LESSON: SubjectLesson = {
  id: 'coding',
  moduleTag: 'Module 01 · Think in steps',
  testTitle: 'Module 01 test · find the largest number',
  testNote:
    'The whole coding dashboard is open for the test — read the brief, write your solution in the editor, run the sample, then submit to all four checks.',
  testBlurb:
    'Lesson complete. The test opens the whole coding dashboard — brief, editor, output and all four checks. Take your time.',
  segments: [
    {
      id: 'c1',
      sage: 'Welcome. Coding is step-by-step thinking in a stricter voice. One small problem today — find the largest number in a list — and we build the solution one line at a time.',
      holdMs: 2200,
      tool: {
        kind: 'code',
        language: 'python',
        code: `def find_largest(numbers):
    # 1. start with a guess
    # 2. check every number
    # 3. keep the bigger one
    # 4. hand the answer back`,
        caption: 'The plan, in four comments — we will replace each one with real code.',
      },
      blocks: [
        { kind: 'kicker', text: 'MODULE 01 · LIVE LESSON' },
        { kind: 'title', text: 'Find the largest number' },
        {
          kind: 'note',
          text: 'A function takes a non-empty list and hands back the biggest value inside it. Four small ideas, stacked in order.',
        },
        {
          kind: 'facts',
          items: [
            { label: 'input', value: '[4, 9, 2, 11, 3]' },
            { label: 'output', value: '11' },
          ],
        },
      ],
    },
    {
      id: 'c2',
      sage: 'Step one: make a guess. Start with the very first item in the list. Not zero — if every number were negative, zero would beat them all and the answer would be wrong.',
      holdMs: 2800,
      tool: {
        kind: 'code',
        language: 'python',
        code: `def find_largest(numbers):
    largest = numbers[0]`,
        focus: [1],
        caption: 'Line 2 stores the first item as the starting champion.',
      },
      blocks: [
        { kind: 'kicker', text: 'STEP 1 · START WITH A GUESS' },
        { kind: 'code', text: 'largest = numbers[0]' },
        {
          kind: 'note',
          text: 'numbers[0] is the first item. This works for every non-empty list, including all-negative ones.',
        },
      ],
    },
    {
      id: 'c3',
      sage: 'Step two: look at every number in turn. A for loop reaches into the list and hands you one item at a time, from left to right.',
      holdMs: 2600,
      tool: {
        kind: 'code',
        language: 'python',
        code: `def find_largest(numbers):
    largest = numbers[0]
    for number in numbers:`,
        focus: [2],
        caption: 'The loop body is still empty — the comparison goes inside next.',
      },
      blocks: [
        { kind: 'kicker', text: 'STEP 2 · VISIT EACH NUMBER' },
        { kind: 'code', text: 'for number in numbers:' },
        { kind: 'note', text: 'Everything indented under the loop repeats once for each item in the list.' },
      ],
    },
    {
      id: 'c4',
      sage: 'Step three: compare. If the number in your hand is bigger than the current largest, replace it. Only say yes when it truly is bigger.',
      holdMs: 2800,
      tool: {
        kind: 'code',
        language: 'python',
        code: `def find_largest(numbers):
    largest = numbers[0]
    for number in numbers:
        if number > largest:
            largest = number`,
        focus: [3, 4],
        caption: 'Is the new number bigger? Yes → replace. No → move on.',
      },
      blocks: [
        { kind: 'kicker', text: 'STEP 3 · COMPARE AND REPLACE' },
        { kind: 'code', text: 'if number > largest:\n    largest = number' },
        {
          kind: 'bullets',
          items: ['number bigger → largest takes the new value', 'equal or smaller → leave it alone'],
        },
      ],
    },
    {
      id: 'c5',
      sage: 'Last step: hand the answer back. Return largest from the function, then print a call so you can see the result.',
      holdMs: 2800,
      tool: {
        kind: 'code',
        language: 'python',
        code: `def find_largest(numbers):
    largest = numbers[0]
    for number in numbers:
        if number > largest:
            largest = number
    return largest

print(find_largest([4, 9, 2, 11, 3]))`,
        focus: [5],
        output: '11',
        outputVisible: true,
        caption: 'The function is complete. The console shows the sample run.',
      },
      blocks: [
        { kind: 'kicker', text: 'STEP 4 · RETURN THE ANSWER' },
        { kind: 'code', text: 'return largest' },
        { kind: 'note', text: 'return is what the function gives back. print only displays it.' },
      ],
    },
    {
      id: 'c6',
      sage: 'Let us walk the list 4, 9, 2, 11, 3. Largest starts at 4. Nine is bigger, so it takes over. Two is not. Eleven is. Three is not. The answer is eleven.',
      holdMs: 3000,
      tool: {
        kind: 'trace',
        columns: ['number', 'bigger?', 'largest'],
        rows: [
          ['4 · start', '—', '4'],
          ['9', 'yes', '9'],
          ['2', 'no', '9'],
          ['11', 'yes', '11'],
          ['3', 'no', '11'],
        ],
        caption: 'Rows in green are the moments largest changes.',
      },
      blocks: [
        { kind: 'kicker', text: 'WATCH THE VARIABLE' },
        { kind: 'note', text: 'largest never goes backwards. It changes only when a bigger number arrives.' },
      ],
    },
    {
      id: 'c7',
      sage: 'Now the trap. What if every number is negative? Start from minus eight: minus two is bigger, so it wins. If you had started from zero, the function would return zero — wrong.',
      holdMs: 3000,
      tool: {
        kind: 'trace',
        columns: ['number', 'bigger?', 'largest'],
        rows: [
          ['−8 · start', '—', '−8'],
          ['−2', 'yes', '−2'],
          ['−11', 'no', '−2'],
        ],
        caption: 'A low start would have hidden the real answer.',
      },
      blocks: [
        { kind: 'kicker', text: 'EDGE CASE · ALL NEGATIVES' },
        { kind: 'code', text: 'find_largest([-8, -2, -11])  →  -2' },
        {
          kind: 'bullets',
          items: ['first item = −8', '0 would beat every negative number', 'numbers[0] is safe for any non-empty list'],
        },
      ],
    },
    {
      id: 'c8',
      sage: 'Same four moves in JavaScript: let for the guess, for of for the loop, if to compare, return to hand it back. The words change; the thinking does not.',
      holdMs: 2800,
      tool: {
        kind: 'code',
        language: 'javascript',
        code: `function findLargest(numbers) {
    let largest = numbers[0];
    for (const number of numbers) {
        if (number > largest) {
            largest = number;
        }
    }
    return largest;
}

console.log(findLargest([4, 9, 2, 11, 3]));`,
        focus: [1, 2, 3, 4, 7],
        output: '11',
        outputVisible: true,
        caption: 'Same structure, different syntax.',
      },
      blocks: [
        { kind: 'kicker', text: 'SAME IDEA · ANOTHER LANGUAGE' },
        {
          kind: 'bullets',
          items: [
            'Python: for number in numbers:',
            'JavaScript: for (const number of numbers) {',
            'Both: compare, update, return',
          ],
        },
      ],
    },
    {
      id: 'c9',
      sage: 'That is the whole pattern: guess, loop, compare, return. Now the full dashboard opens — brief, editor and all four checks. Take your time and make it yours.',
      holdMs: 1600,
      blocks: [
        { kind: 'kicker', text: 'THE RULE' },
        { kind: 'title', text: 'guess → loop → compare → return' },
        { kind: 'rule', text: 'Test next · whole dashboard · editor, output, test suite' },
      ],
    },
  ],
  askSamples: ['Why start with numbers[0]?', 'What does return do?', 'Show me the JavaScript version'],
  askReplies: [
    {
      match: /(zero|negative|first|start|numbers\[0\])/i,
      text: 'Start with largest = numbers[0]. If you started at 0, a list of all negatives would wrongly return 0.',
    },
    {
      match: /(loop|for|repeat|each)/i,
      text: 'for number in numbers: visits one item per turn, left to right. The indented lines under it repeat for each item.',
    },
    {
      match: /(return|print|output|hand)/i,
      text: 'return hands the answer back to whoever called the function. print only displays it on screen — the test checks the returned value.',
    },
    {
      match: /(javascript|js|function|const|let)/i,
      text: 'In JavaScript the same four steps become let, for…of, if and return. Same thinking, different words.',
    },
    {
      match: /(compare|bigger|larger|if|equal)/i,
      text: 'Compare with >: if number > largest, update largest. Equal values leave largest unchanged.',
    },
  ],
  fallbackReply:
    'Read the line on the board from left to right. Tell me which step you want — guess, loop, compare, return — and I will explain it again.',
}
