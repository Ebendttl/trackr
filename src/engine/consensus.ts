import { median } from './clean';
import { match, type Match } from './match';
import { Route } from './route';
import type { Point, Track } from './types';

const SPACING = 4;
/** How far along the route corrections are blended, in metres. */
const BLUR = 30;

/**
 * Bends a first guess at the route onto the middle of every attempt.
 *
 * No map is needed. Nobody knows where the runner truly was, but a gap only
 * depends on how the attempts differ from each other, and the middle line is the
 * natural thing to measure those differences from. Error that every attempt
 * shares, such as a tall building pushing them all the same way, moves the
 * middle line with them and drops out.
 */
export function consensus(first: Route, tracks: readonly Track[], rounds = 3): { route: Route; matches: Match[] } {
  let route = smooth(first.resampled(SPACING));
  let matches = tracks.map((t) => match(t, route));
  for (let round = 0; round < rounds; round++) {
    const n = route.points.length;
    const spacing = route.length / (route.closed ? n : n - 1);
    const offsets: number[][] = Array.from({ length: n }, () => []);
    const buffer = new Float64Array(4);
    tracks.forEach((track, k) => addOffsets(track, matches[k]!, route, spacing, offsets, buffer));

    const shifts = blurred(offsets.map((o) => (o.length === 0 ? NaN : middleOf(o))), route.closed);
    const moved = route.points.map((p, i): Point => {
      const by = Math.max(-15, Math.min(15, shifts[i]!));
      const before = route.points[route.closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!;
      const after = route.points[route.closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
      const len = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      return { x: p.x - ((after.y - before.y) / len) * by, y: p.y + ((after.x - before.x) / len) * by };
    });
    route = smooth(new Route(moved, route.closed).resampled(SPACING));
    matches = tracks.map((t) => match(t, route));
  }
  return { route, matches };
}

/**
 * The average of the offsets nearest the median. One wild pass can't drag the
 * line away, but with only a few passes they all still count.
 */
function middleOf(offsets: number[]): number {
  const centre = median(offsets);
  const spread = median(offsets.map((v) => Math.abs(v - centre)));
  const near = offsets.filter((v) => Math.abs(v - centre) <= 3 * spread + 2);
  return near.reduce((a, b) => a + b, 0) / near.length;
}

/**
 * Smooths the corrections along the route. The line should follow the broad
 * shape that the attempts share, not every wobble of each one: a line that hugs
 * its own data makes that data look more accurate than it is.
 */
function blurred(shifts: readonly number[], closed: boolean): number[] {
  const n = shifts.length;
  const width = BLUR / SPACING;
  const reach = Math.min(Math.ceil(2.5 * width), Math.floor(n / 2) - 1);
  return shifts.map((_, i) => {
    let sum = 0;
    let weight = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = closed ? (i + k + n) % n : i + k;
      const v = shifts[j];
      if (v === undefined || Number.isNaN(v)) continue;
      const w = Math.exp(-0.5 * (k / width) ** 2);
      sum += w * v;
      weight += w;
    }
    return weight > 0 ? sum / weight : 0;
  });
}

/** Notes how far left of the line a track passes each point of the route. */
function addOffsets(
  track: Track,
  m: Match,
  route: Route,
  spacing: number,
  offsets: number[][],
  buffer: Float64Array,
): void {
  const n = offsets.length;
  let beforeS = NaN;
  let beforeOffset = 0;
  for (let i = 0; i < track.t.length; i++) {
    const s = m.s[i]!;
    if (Number.isNaN(s)) {
      beforeS = NaN;
      continue;
    }
    route.sample(s, buffer);
    const offset = (track.y[i]! - buffer[1]!) * buffer[2]! - (track.x[i]! - buffer[0]!) * buffer[3]!;
    if (s > beforeS && s - beforeS < 80) {
      for (let g = Math.ceil(beforeS / spacing); g * spacing <= s; g++) {
        const index = route.closed ? ((g % n) + n) % n : g;
        if (index < 0 || index >= n) continue;
        const f = (g * spacing - beforeS) / (s - beforeS);
        offsets[index]!.push(beforeOffset + (offset - beforeOffset) * f);
      }
    }
    if (!(s <= beforeS)) {
      beforeS = s;
      beforeOffset = offset;
    }
  }
}

/** A light rounding of the line, so its direction doesn't jump from point to point. */
function smooth(route: Route): Route {
  const { points, closed } = route;
  const n = points.length;
  const weights = [0.06, 0.24, 0.4, 0.24, 0.06];
  if (n < 7) return route;
  return new Route(
    points.map((p, i) => {
      if (!closed && (i < 2 || i > n - 3)) return p;
      let x = 0;
      let y = 0;
      for (let k = -2; k <= 2; k++) {
        const q = points[(i + k + n) % n]!;
        x += q.x * weights[k + 2]!;
        y += q.y * weights[k + 2]!;
      }
      return { x, y };
    }),
    closed,
  );
}
