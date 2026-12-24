import { median } from './clean';
import type { Point, Track } from './types';

/** Metres between the points of a path. */
export const STEP = 5;
const SHORTEST_LAP = 150;
const GATE = 28;

export interface Loop {
  /** One lap as a closed ring of points. */
  ring: Point[];
  length: number;
}

/**
 * Decides whether a recording goes round and round, and if so returns one lap.
 *
 * It plants gates across the path and measures the ground covered between
 * passes in the same direction. On a loop every gate gives the same answer. On
 * an out-and-back the return leg passes the other way and doesn't count.
 */
export function findLoop(track: Track): Loop | null {
  const path = byDistance(track);
  const total = (path.length - 1) * STEP;
  if (total < SHORTEST_LAP * 1.8) return null;

  const gatesTried = 24;
  const intervals: number[] = [];
  for (let g = 0; g < gatesTried; g++) {
    const at = Math.round(((g + 0.5) / gatesTried) * path.length * 0.5);
    const found = nextPass(path, at);
    if (found === null) continue;
    intervals.push(found * STEP);
  }
  const length = lapThatExplains(intervals, gatesTried * 0.7);
  if (length === null) return null;

  // Prefer a lap from the middle, away from the shuffling at start and stop.
  const laps = total / length;
  const middle = Math.max(0, Math.round(((laps - 1) / 2) * (length / STEP)));
  let start = middle;
  let end: number | null = null;
  // If the signal was poor there, try a little to either side.
  for (let k = 0; end === null && k < 12; k++) {
    start = Math.max(0, middle + Math.round(((k % 2 ? k : -k) * length) / STEP / 24));
    end = start < path.length ? nextPass(path, start, length) : null;
  }
  if (end === null) return null;
  const lap = path.slice(start, start + end);
  // Drift leaves the two ends apart. Spread that over the whole lap.
  const gapX = path[start + end]!.x - lap[0]!.x;
  const gapY = path[start + end]!.y - lap[0]!.y;
  const ring = lap.map((p, i) => ({ x: p.x - (gapX * i) / lap.length, y: p.y - (gapY * i) / lap.length }));
  return { ring, length: ring.length * STEP };
}

/**
 * The lap that most gates agree with. A gate can miss a lap when the signal
 * strays or drops out, and then it measures two, so whole multiples count as
 * agreeing, as long as enough gates saw a single lap.
 */
function lapThatExplains(intervals: readonly number[], needed: number): number | null {
  let best = 0;
  let lap: number | null = null;
  for (let guess = Math.min(...intervals); guess <= Math.max(...intervals); guess += STEP) {
    const near = (v: number, laps: number) => Math.abs(v - laps * guess) < laps * Math.max(30, 0.12 * guess);
    const single = intervals.filter((v) => near(v, 1));
    const several = intervals.filter((v) => !near(v, 1) && (near(v, 2) || near(v, 3)));
    if (single.length < needed * 0.5 || single.length + several.length < needed) continue;
    const score = 2 * single.length + several.length;
    if (score > best) [best, lap] = [score, median(single)];
  }
  return lap;
}

/** Steps until the path next comes by the same place the same way, or null. Given a lap length, only looks near it. */
function nextPass(path: readonly Point[], at: number, lap?: number): number | null {
  const here = path[at]!;
  const [hx, hy] = heading(path, at);
  let best = Infinity;
  let found: number | null = null;
  const from = lap ? 0.8 * lap : SHORTEST_LAP;
  const to = lap ? at + (1.25 * lap) / STEP : path.length;
  for (let j = at + Math.round(from / STEP); j < Math.min(to, path.length); j++) {
    const p = path[j]!;
    const d = Math.hypot(p.x - here.x, p.y - here.y);
    const [jx, jy] = heading(path, j);
    if (d < GATE && hx * jx + hy * jy > 0.5) {
      if (d < best) {
        best = d;
        found = j - at;
      }
    } else if (found !== null && d > GATE * 1.5) break;
  }
  return found;
}

function heading(path: readonly Point[], i: number): [number, number] {
  const a = path[Math.max(0, i - 3)]!;
  const b = path[Math.min(path.length - 1, i + 3)]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return [(b.x - a.x) / len, (b.y - a.y) / len];
}

/** The path with a point every few metres of ground covered, which removes pauses. */
export function byDistance(track: Track, step = STEP): Point[] {
  const out: Point[] = [{ x: track.x[0]!, y: track.y[0]! }];
  let last = out[0]!;
  for (let i = 1; i < track.t.length; i++) {
    const to = { x: track.x[i]!, y: track.y[i]! };
    let d = Math.hypot(to.x - last.x, to.y - last.y);
    while (d >= step) {
      last = { x: last.x + ((to.x - last.x) * step) / d, y: last.y + ((to.y - last.y) * step) / d };
      out.push(last);
      d -= step;
    }
  }
  return out;
}
