/** Ranges shown to people hold the truth nine times in ten. */
export const RANGE = 0.9;
/** A winner is named only at this level of certainty. See docs/method-log.md, entry 1. */
export const SURE = 0.99;
/** Small gaps, and races with a moved line, need more. Entry 7 says why. */
export const SURER = 0.995;
/** Stated gaps below this many seconds count as small. */
export const SMALL = 2;

export interface Range {
  low: number;
  mid: number;
  high: number;
}

export interface Gap {
  /** Seconds by which the second attempt was slower. Negative if it was faster. */
  seconds: Range;
  /** Chance that the first attempt was the faster one. */
  firstFaster: number;
  winner: 'first' | 'second' | null;
  /** The measured gap, in seconds, at which a winner would be named with GPS as good as this. */
  needed: number;
}

export function quantile(sorted: Float64Array, q: number): number {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const a = sorted[lo]!;
  return a + (sorted[Math.min(lo + 1, sorted.length - 1)]! - a) * (at - lo);
}

export function rangeOf(values: Float64Array, share = RANGE): Range {
  const sorted = values.slice().sort();
  return { low: quantile(sorted, (1 - share) / 2), mid: quantile(sorted, 0.5), high: quantile(sorted, (1 + share) / 2) };
}

/** Compares two attempts draw by draw, so whatever error they share cancels. */
export function gapBetween(first: Float64Array, second: Float64Array, careful = false): Gap {
  const gap = first.map((v, i) => second[i]! - v);
  let ahead = 0;
  for (const g of gap) ahead += g > 0 ? 1 : g === 0 ? 0.5 : 0;
  const firstFaster = ahead / gap.length;
  const seconds = rangeOf(gap);
  const bar = careful || Math.abs(seconds.mid) < SMALL ? SURER : SURE;
  return { seconds, firstFaster, needed: gapNeeded(gap, seconds.mid, careful), winner: firstFaster >= bar ? 'first' : 1 - firstFaster >= bar ? 'second' : null };
}

/**
 * How far apart two attempts would have to measure for a winner to be named,
 * whichever of them led. The doubt is what these recordings gave, and only the
 * gap changes: the draws slide along until the rule above would name someone.
 */
function gapNeeded(gap: Float64Array, mid: number, careful: boolean): number {
  const sorted = gap.slice().sort();
  const room = (bar: number) => Math.max(mid - quantile(sorted, 1 - bar), quantile(sorted, bar) - mid);
  const strict = room(SURER);
  // From two seconds up the lighter rule applies, so a wide gap may need less than the strict one asks.
  return careful || strict < SMALL ? strict : Math.max(SMALL, room(SURE));
}

/**
 * The odds as "16 of 20", for the likelier of the two. Rounding never says 20 of
 * 20 about a race that is too close to call.
 */
export function inTwenty(gap: Gap): { likelier: 'first' | 'second'; wins: number } {
  const chance = Math.max(gap.firstFaster, 1 - gap.firstFaster);
  return {
    likelier: gap.firstFaster >= 0.5 ? 'first' : 'second',
    wins: gap.winner ? 20 : Math.min(19, Math.round(chance * 20)),
  };
}
