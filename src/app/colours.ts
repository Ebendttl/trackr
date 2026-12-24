/**
 * Two colours are ever compared, so two are ever used. Blue is the run being
 * asked about, yellow is the one it is up against, and where they mix the page
 * turns green. Every other run stays grey. tests/colours.test.ts checks that
 * they can still be told apart with the common kinds of colour blindness.
 */
export const COLOURS = {
  first: '#1fb4ff',
  second: '#ffd800',
  other: '#8b92a1',
  dark: '#10131c',
  page: '#ffffff',
} as const;
