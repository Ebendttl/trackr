import type { Route } from './route';
import type { Track } from './types';

/** How far off the line a fix may be and still belong to it, in metres. */
const REACH = 45;
/** Legs further off than this in either direction can't be within reach. */
const FAR = REACH + 60;

export interface Match {
  /** Distance along the route for each fix, counting up through laps. NaN where the fix is off the route. */
  s: Float64Array;
  /** Share of fixes that lie on the route. */
  onRoute: number;
  /** Typical distance from the line, in metres. */
  offset: number;
}

interface Candidate {
  s: number;
  cost: number;
  from: number;
  /** Distance added since the previous matched fix. */
  step: number;
}

/**
 * Finds where on the route each fix belongs.
 *
 * The nearest point isn't enough: an out-and-back passes every place twice, and
 * a loop ends where it began. So each fix keeps every plausible place, and the
 * cheapest path through all of them wins (the Viterbi algorithm). A path is
 * cheap when fixes are near the line and progress along the route agrees with
 * the ground covered.
 */
export function match(track: Track, route: Route): Match {
  const n = track.t.length;
  const columns: { fix: number; places: Candidate[] }[] = [];
  let previous: { fix: number; places: Candidate[] } | null = null;

  for (let i = 0; i < n; i++) {
    const places = placesNear(route, track.x[i]!, track.y[i]!);
    if (places.length === 0) continue;
    if (previous) {
      const moved = Math.hypot(track.x[i]! - track.x[previous.fix]!, track.y[i]! - track.y[previous.fix]!);
      const spread = 4 + 0.35 * moved;
      for (const here of places) {
        let best = Infinity;
        for (let k = 0; k < previous.places.length; k++) {
          const before = previous.places[k]!;
          let step = here.s - before.s;
          if (route.closed) step -= Math.round(step / route.length) * route.length;
          const miss = (step - moved) / spread;
          const cost = before.cost + Math.min(25, 0.5 * miss * miss) + (step < -6 ? 2 : 0);
          if (cost < best) {
            best = cost;
            here.from = k;
            here.step = step;
          }
        }
        here.cost += best;
      }
    }
    previous = { fix: i, places };
    columns.push(previous);
  }

  const s = new Float64Array(n).fill(NaN);
  if (columns.length === 0) return { s, onRoute: 0, offset: Infinity };

  const last = columns.at(-1)!.places;
  let k = last.reduce((best, c, i) => (c.cost < last[best]!.cost ? i : best), 0);
  const steps = new Float64Array(columns.length);
  let first = 0;
  for (let c = columns.length - 1; c >= 0; c--) {
    const place = columns[c]!.places[k]!;
    steps[c] = c === 0 ? 0 : place.step;
    if (c === 0) first = place.s;
    k = place.from;
  }
  // Start at or just below zero, so the first full lap begins at the first line.
  let at = route.closed && first > route.length - REACH ? first - route.length : first;
  for (let c = 0; c < columns.length; c++) s[columns[c]!.fix] = at += steps[c]!;
  if (!route.closed) keepLongestRun(track, s, columns);

  const buffer = new Float64Array(4);
  const offsets: number[] = [];
  for (const { fix } of columns) {
    route.sample(s[fix]!, buffer);
    offsets.push(Math.hypot(track.x[fix]! - buffer[0]!, track.y[fix]! - buffer[1]!));
  }
  offsets.sort((a, b) => a - b);
  return { s, onRoute: columns.length / n, offset: offsets[offsets.length >> 1]! };
}

/**
 * A one-lap recording often begins a little before the route does, on ground the
 * route only reaches again at its end, so its first fixes can land on the wrong
 * end and then leap the whole length. The longest stretch without a leap is
 * right. The rest is placed again, working outwards from it.
 */
function keepLongestRun(track: Track, s: Float64Array, columns: readonly { fix: number; places: Candidate[] }[]): void {
  const moved = (a: number, b: number) => Math.hypot(track.x[b]! - track.x[a]!, track.y[b]! - track.y[a]!);
  let best: [number, number] = [0, 0];
  let from = 0;
  for (let c = 1; c <= columns.length; c++) {
    if (c < columns.length) {
      const [a, b] = [columns[c - 1]!.fix, columns[c]!.fix];
      if (Math.abs(s[b]! - s[a]!) < moved(a, b) * 2 + 100) continue;
    }
    if (c - from > best[1] - best[0]) best = [from, c];
    from = c;
  }
  const extend = (c: number, way: 1 | -1) => {
    let placed = c - way;
    let lost = false;
    for (; c >= 0 && c < columns.length; c += way) {
      const { fix, places } = columns[c]!;
      const near = columns[placed]!.fix;
      const ground = moved(near, fix);
      const place = lost ? undefined : places.find((p) => Math.abs((p.s - s[near]!) * way - ground) < 12 + 0.5 * ground);
      s[fix] = place ? place.s : NaN;
      if (place) placed = c;
      else if (Math.abs(track.t[fix]! - track.t[near]!) > 60) lost = true;
    }
  };
  extend(best[0] - 1, -1);
  extend(best[1], 1);
}

/** Every separate place where the route passes within reach of a point. */
function placesNear(route: Route, x: number, y: number): Candidate[] {
  const { points, closed } = route;
  const n = points.length;
  const legs = closed ? n : n - 1;
  const out: Candidate[] = [];
  let bestInRun = Infinity;
  let bestS = 0;
  const flush = () => {
    if (bestInRun < REACH) {
      const pull = bestInRun / 9;
      out.push({ s: bestS, cost: 0.5 * pull * pull, from: 0, step: 0 });
    }
    bestInRun = Infinity;
  };
  // A run of legs all within reach is one pass by this place, split where the
  // distance dips twice so that tight hairpins keep both sides.
  let rising = false;
  let lastDistance = Infinity;
  for (let i = 0; i < legs; i++) {
    const a = points[i]!;
    const b = points[i + 1 === n ? 0 : i + 1]!;
    if (Math.min(Math.abs(a.x - x), Math.abs(b.x - x)) > FAR || Math.min(Math.abs(a.y - y), Math.abs(b.y - y)) > FAR) {
      flush();
      rising = false;
      lastDistance = Infinity;
      continue;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    // An open route carries straight on past its ends, so that a fix from just
    // before the start is just before the start, not standing on it.
    const least = !closed && i === 0 ? -REACH / Math.sqrt(len2) : 0;
    const most = !closed && i === legs - 1 ? 1 + REACH / Math.sqrt(len2) : 1;
    const f = Math.min(most, Math.max(least, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    const d = Math.hypot(a.x + f * dx - x, a.y + f * dy - y);
    if (d >= REACH) {
      flush();
      rising = false;
    } else {
      if (rising && d < lastDistance - 1e-9) {
        flush();
        rising = false;
      } else if (d > lastDistance + 1e-9) rising = true;
      if (d < bestInRun) {
        bestInRun = d;
        bestS = route.distanceOf(i) + f * Math.sqrt(len2);
      }
    }
    lastDistance = d;
  }
  flush();
  return out;
}
