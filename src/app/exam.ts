/**
 * Exam 3's results, as the pages quote them. tests/pages.test.ts reads
 * docs/results/exam-3.txt and fails if the two ever differ.
 */
export const EXAM = {
  races: 3000,
  equal: { pairs: 3052, trackr: 1.1, simple: 78.0 },
  real: { pairs: 6317, trackrWrong: 2, simpleWrong: 12.5, tooClose: 45.5, simpleNone: 7.8 },
  ranges: { separate: 91.9, laps: 93.3 },
  far: { named: 97.7 },
  small: { wrong: 4.5, of: 67 },
  /** How often the likelier run really won, for each band of stated odds. */
  odds: [
    { said: 54.9, happened: 59.1 },
    { said: 64.7, happened: 62.9 },
    { said: 75.0, happened: 73.4 },
    { said: 85.2, happened: 86.6 },
    { said: 95.6, happened: 95.9 },
    { said: 99.9, happened: 99.9 },
  ],
} as const;
