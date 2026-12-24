/** One recorded position. Time is in seconds on any clock, as long as it is steady. */
export interface Fix {
  t: number;
  lat: number;
  lon: number;
}

/** One file's worth of positions, from pressing start to pressing stop. */
export interface Recording {
  id: string;
  name: string;
  fixes: Fix[];
  /** True when the file says it was made by Trackr's own simulator. */
  simulated?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

/** A recording cleaned and laid on a flat plane, in metres. */
export interface Track {
  id: string;
  name: string;
  t: Float64Array;
  x: Float64Array;
  y: Float64Array;
  /** When fixes were thrown away as jumps, in the same clock. */
  jumps: number[];
}

/** Why something can't be raced, in words a person can act on. */
export class RaceError extends Error {
  override name = 'RaceError';
}
