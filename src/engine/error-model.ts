/**
 * How GPS goes wrong, as the engine sees it. Sizes are metres in each direction,
 * for a typical recording. Each recording then gets sizes of its own.
 *
 * GPS error drifts. A fix that is 3 m out is followed by another about 3 m out,
 * so averaging many fixes doesn't wear the error away. Each part below fades by
 * a factor of e over its `Seconds`: a first-order Gauss-Markov process, the
 * usual model in navigation work.
 */
export interface ErrorModel {
  /** Satellite geometry and the atmosphere. Laps minutes apart still share it. */
  slow: number;
  slowSeconds: number;
  /** Reflections, and the receiver finding its feet. */
  fast: number;
  fastSeconds: number;
  /** Independent from one fix to the next. Small, because receivers smooth. */
  jitter: number;
  /**
   * Which part of the road the athlete uses. Real movement, but only sideways.
   * Kept smaller than people really stray: sideways scatter that is blamed on
   * the athlete is scatter the GPS gets away with, and the ranges come out too
   * narrow. See docs/method-log.md, entry 2.
   */
  lane: number;
  laneMetres: number;
}

export const ERROR_MODEL: ErrorModel = {
  slow: 2.0,
  slowSeconds: 1000,
  fast: 1.5,
  fastSeconds: 30,
  jitter: 0.15,
  lane: 0.5,
  laneMetres: 50,
};

/**
 * What is tried for each recording: sizes as multiples of the typical one, and
 * how long the faster error lasts.
 *
 * Slow error hardly shows. A smooth, tidy track can sit 3 m off for a whole run,
 * and judging it by its wobble would call it accurate. So the slow part is given
 * so long a life that it adds no wobble of its own, and nothing about the wobble
 * can argue its size down. Everything the recording can't rule out is kept, and
 * each possibility gets its share of the draws.
 */
export const SLOW_SIZES = [0.4, 0.65, 1, 1.5, 2.3, 3.5] as const;
export const FAST_SIZES = [0.25, 0.4, 0.65, 1, 1.6, 2.5, 4] as const;
export const FAST_SECONDS = [8, 25, 75, 200] as const;
/** How far, as a factor, sizes stray from typical before the recording has had its say. */
export const SIZE_SPREAD = 0.6;

/** How freely speed wanders, in m²/s³. A steady run sits low, a stop-start ride high. */
export const WANDER = [0.002, 0.01, 0.05, 0.25] as const;

/**
 * Real error never follows a model exactly. On the tuning races, errors came out
 * 6% to 8% larger than the engine claimed, mostly where a jump met a silence, so
 * every range is widened by this much.
 */
export const ALLOWANCE = 1.08;
