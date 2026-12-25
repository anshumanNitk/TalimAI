export interface EquationStep {
  question: string
  expected: string
  hint: string
  options?: string[]
}

export interface EquationTask {
  title: string
  prompt: string
  steps: EquationStep[]
  result: string
}

export const EQUATION_TASK: EquationTask = {
  title: 'Solve 2x + y = 4 and x − y = 1',
  prompt: '2x + y = 4, x − y = 1',
  steps: [
    {
      question: 'Which move removes y?',
      expected: 'Add the equations',
      hint: 'Look at +y and −y.',
      options: ['Subtract them', 'Add the equations', 'Multiply them'],
    },
    {
      question: 'After that move, 3x =',
      expected: '5',
      hint: 'Add the right-hand sides, 4 and 1.',
    },
    {
      question: 'So x =',
      expected: '5/3',
      hint: 'Divide by 3 and keep it as a fraction.',
    },
    {
      question: 'Using x − y = 1, y =',
      expected: '2/3',
      hint: 'y is 1 less than x.',
    },
  ],
  result: 'x = 5/3 and y = 2/3',
}

export const MATHS_XP = {
  predict: 20,
  equations: 30,
}

export const CODING_LANGUAGES = ['python', 'javascript'] as const
export type CodingLanguage = (typeof CODING_LANGUAGES)[number]

export interface CodingTest {
  name: string
  input: string
}

export interface CodingProblem {
  number: string
  title: string
  brief: string
  example: { input: string; output: string }
  considerations: string[]
  hint: string
  tests: CodingTest[]
  starter: Record<CodingLanguage, string>
  solvedXp: number
}

export const CODING_PROBLEM: CodingProblem = {
  number: '01',
  title: 'Find the largest number',
  brief: 'Write a function that returns the largest value in a non-empty list.',
  example: { input: '[4, 9, 2, 11, 3]', output: '11' },
  considerations: [
    'What should the initial largest value be?',
    'How do you compare each new number?',
    'What happens when every number is negative?',
    'Can the list contain repeated maximum values?',
  ],
  hint: 'Start with the first item as the current maximum. Then inspect each remaining item and update only when you find a larger one.',
  tests: [
    { name: 'Basic list', input: '[4, 9, 2, 11, 3] → 11' },
    { name: 'Negative values', input: '[-8, -2, -11] → -2' },
    { name: 'Repeated maximum', input: '[5, 5, 1] → 5' },
    { name: 'Single value', input: '[7] → 7' },
  ],
  starter: {
    python: `def find_largest(numbers):
    largest = numbers[0]
    for number in numbers:
        if number > largest:
            largest = number
    return largest

print(find_largest([4, 9, 2, 11, 3]))`,
    javascript: `function findLargest(numbers) {
    let largest = numbers[0];
    for (const number of numbers) {
        if (number > largest) {
            largest = number;
        }
    }
    return largest;
}

console.log(findLargest([4, 9, 2, 11, 3]));`,
  },
  solvedXp: 40,
}
