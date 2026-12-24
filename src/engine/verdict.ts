/** Ranges shown to people hold the truth nine times in ten. */
export const RANGE = 0.9;
/** A winner is named only at this level of certainty. See docs/method-log.md, entry 1. */
export const SURE = 0.99;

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
export function gapBetween(first: Float64Array, second: Float64Array): Gap {
  const gap = first.map((v, i) => second[i]! - v);
  let ahead = 0;
  for (const g of gap) ahead += g > 0 ? 1 : g === 0 ? 0.5 : 0;
  const firstFaster = ahead / gap.length;
  return {
    seconds: rangeOf(gap),
    firstFaster,
    winner: firstFaster >= SURE ? 'first' : firstFaster <= 1 - SURE ? 'second' : null,
  };
}
