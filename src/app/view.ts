import { type Caution, cautionsFor, type Race } from '../engine/race';
import { type Gap, gapBetween, type Range, rangeOf } from '../engine/verdict';

/** Ways of reading the GPS that each race works out. The exams were run with the same number. */
export const DRAWS = 500;
/** Metres between the lines that are worked out in advance. Any line between two is read off them. */
const LINE_EVERY = 10;
/** Long routes get wider spacing, so that a marathon still fits in a phone's memory. */
const MOST_LINES = 420;

/**
 * A finished race as plain data, so a worker can hand it to the page. It holds
 * every draw at every line, which means dragging the line needs no engine.
 */
export interface RaceView {
  /** True for made-up races. Whatever shows a race must say so. */
  simulated: boolean;
  length: number;
  closed: boolean;
  draws: number;
  lines: number;
  /** The raced stretch of road as x, y, direction x, direction y, once per line. */
  road: Float32Array;
  /** Where each recording began and ended, as x then y. Sharing hides the road near these. */
  ends: number[];
  moved: { start: number; finish: number };
  runs: RunView[];
  leftOut: { name: string; why: string }[];
}

export interface RunView {
  id: string;
  name: string;
  /** Seconds since the start, for each line and then each draw. */
  times: Float32Array;
  /** The middle draw at each line. */
  middle: Float32Array;
  /** Chance at each line that a jump misled the engine, the start line's included. */
  misled: Float32Array;
}

export function viewOf(race: Race, simulated: boolean): RaceView {
  const lines = Math.min(MOST_LINES, Math.ceil(race.length / LINE_EVERY) + 1);
  const at = (i: number) => (race.length * i) / (lines - 1);
  const road = new Float32Array(lines * 4);
  const here = new Float64Array(4);
  for (let i = 0; i < lines; i++) {
    race.route.sample(race.start + at(i), here);
    road.set(here, i * 4);
  }
  const draws = race.attempts[0]!.session.draws;
  const runs = race.attempts.map((a): RunView => {
    const times = new Float32Array(lines * draws);
    const middle = new Float32Array(lines);
    const misled = new Float32Array(lines);
    const from = a.session.crossing(a.origin)!;
    const atStart = a.session.misled(a.origin);
    for (let i = 1; i < lines; i++) {
      // Rounding can put the last line a hair past the end.
      const to = a.session.crossing(Math.min(a.session.to, a.origin + at(i)))!;
      const row = to.map((t, d) => t - from[d]!);
      times.set(row, i * draws);
      middle[i] = rangeOf(row).mid;
      misled[i] = Math.max(atStart, a.session.misled(a.origin + at(i)));
    }
    return { id: a.id, name: a.name, times, middle, misled };
  });
  const ends = [...new Set(race.attempts.map((a) => a.session.track))].flatMap(({ x, y }) => [x[0]!, y[0]!, x.at(-1)!, y.at(-1)!]).map(Math.round);
  return { simulated, ends, length: race.length, closed: race.route.closed, draws, lines, road, moved: race.moved, runs, leftOut: race.leftOut };
}

/** Which two stored lines a distance falls between, and how far along. */
function between(view: RaceView, distance: number): [line: number, part: number] {
  const at = Math.min(1, Math.max(0, distance / view.length)) * (view.lines - 1);
  const line = Math.min(view.lines - 2, Math.floor(at));
  return [line, at - line];
}

/** Every draw of one run's time at a line. */
export function timesAt(view: RaceView, run: RunView, distance: number): Float64Array {
  const [line, part] = between(view, distance);
  const a = line * view.draws;
  const b = a + view.draws;
  return Float64Array.from({ length: view.draws }, (_, d) => run.times[a + d]! * (1 - part) + run.times[b + d]! * part);
}

export function middleAt(view: RaceView, run: RunView, distance: number): number {
  const [line, part] = between(view, distance);
  return run.middle[line]! * (1 - part) + run.middle[line + 1]! * part;
}

/** How far a run has got after so many seconds, by its middle draw. */
export function distanceAt(view: RaceView, run: RunView, seconds: number): number {
  const m = run.middle;
  if (seconds <= 0) return 0;
  let lo = 0;
  let hi = view.lines - 1;
  if (seconds >= m[hi]!) return view.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m[mid]! <= seconds) lo = mid;
    else hi = mid;
  }
  const part = (seconds - m[lo]!) / Math.max(1e-6, m[hi]! - m[lo]!);
  return (view.length * (lo + part)) / (view.lines - 1);
}

/** Position and direction on the ground, in metres. */
export function roadAt(view: RaceView, distance: number): [x: number, y: number, dx: number, dy: number] {
  const [line, part] = between(view, distance);
  const mix = (k: number) => view.road[line * 4 + k]! * (1 - part) + view.road[line * 4 + 4 + k]! * part;
  return [mix(0), mix(1), mix(2), mix(3)];
}

export type Verdict = Gap & { cautions: Caution[] };

export interface Comparison {
  distance: number;
  /** False while the line is somewhere along the way, where a run can be ahead but can't have won. */
  finish: boolean;
  first: RunView;
  second: RunView;
  verdict: Verdict;
  times: [Range, Range];
  /** Every draw of each run's time, without the error the two share. */
  streaks: [Float64Array, Float64Array];
  /** How much the two streaks overlap: 0 is apart, 1 is one on top of the other. */
  mix: number;
}

/** Everything the page says and shows about two runs at one line. */
export function compare(view: RaceView, first: RunView, second: RunView, distance: number): Comparison {
  const a = timesAt(view, first, distance);
  const b = timesAt(view, second, distance);
  const [line, part] = between(view, distance);
  const near = part > 0.5 ? line + 1 : line;
  const verdict = {
    ...gapBetween(a, b, view.moved.start + view.moved.finish > 0),
    cautions: cautionsFor(view.moved, Math.max(first.misled[near]!, second.misled[near]!)),
  };
  const streaks = withoutShared(a, b);
  return { distance, finish: distance >= view.length - 0.5, first, second, verdict, times: [rangeOf(a), rangeOf(b)], streaks, mix: overlap(...streaks) };
}

/**
 * Laps of one recording share much of their GPS error. That error can't change
 * who was faster, so the gap is surer than either time alone. Streaks drawn at
 * full width would mix where the verdict is certain, and the picture would argue
 * with the words. So each keeps only its part of the doubt about the gap. For
 * separate recordings that is all of it, and nothing changes.
 */
function withoutShared(a: Float64Array, b: Float64Array): [Float64Array, Float64Array] {
  const [ma, va] = meanAndVariance(a);
  const [mb, vb] = meanAndVariance(b);
  const [, gap] = meanAndVariance(a.map((v, i) => b[i]! - v));
  const keep = Math.sqrt(gap / Math.max(1e-9, va + vb));
  return [a.map((v) => ma + (v - ma) * keep), b.map((v) => mb + (v - mb) * keep)];
}

function meanAndVariance(v: Float64Array): [number, number] {
  const mean = v.reduce((x, y) => x + y, 0) / v.length;
  return [mean, v.reduce((x, y) => x + (y - mean) ** 2, 0) / v.length];
}

/** Shared share of two heaps of draws, counted in bins of a tenth of a second or finer. */
function overlap(a: Float64Array, b: Float64Array): number {
  const all = [rangeOf(a, 0.99), rangeOf(b, 0.99)];
  const low = Math.min(...all.map((r) => r.low));
  const high = Math.max(...all.map((r) => r.high));
  const bins = 60;
  const count = (v: Float64Array) => {
    const out = new Float64Array(bins);
    for (const t of v) out[Math.min(bins - 1, Math.max(0, Math.floor(((t - low) / (high - low || 1)) * bins)))]! += 1 / v.length;
    return out;
  };
  const ca = count(a);
  const cb = count(b);
  return ca.reduce((sum, v, i) => sum + Math.min(v, cb[i]!), 0);
}
