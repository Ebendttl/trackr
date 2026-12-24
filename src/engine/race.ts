import { clean, middle, thin } from './clean';
import { consensus } from './consensus';
import { byDistance, findLoop } from './laps';
import { match, type Match } from './match';
import { Plane } from './plane';
import { Route } from './route';
import { OVERRUN, readSession, type Session } from './session';
import { RaceError, type Recording, type Track } from './types';
import { type Gap, gapBetween, rangeOf, type Range } from './verdict';

/** Sections shorter than this say more about GPS than about running. */
const SHORTEST_ROUTE = 150;

/** One go at the route: a whole recording, or one lap of it. */
export interface Attempt {
  id: string;
  name: string;
  /** Lap number, counting from 1, when the recording holds several. */
  lap: number | null;
  session: Session;
  /** Where its start line falls on the session's running distance. */
  origin: number;
}

export interface Race {
  plane: Plane;
  route: Route;
  attempts: Attempt[];
  /** Start line, as a distance along the route. */
  start: number;
  /** Distance from the start line to the finish. */
  length: number;
  leftOut: { name: string; why: string }[];
}

export interface RaceOptions {
  draws?: number;
  /** A place on the ground for the start line, and for the finish on open routes. */
  startAt?: { lat: number; lon: number };
  finishAt?: { lat: number; lon: number };
}

export function setUpRace(recordings: readonly Recording[], options: RaceOptions = {}): Race {
  if (recordings.length === 0) throw new RaceError('There is nothing to race yet.');
  const centre = middle(recordings.flatMap((r) => r.fixes));
  const plane = new Plane(centre.lat, centre.lon);
  const tracks = recordings.map((r) => thin(clean(r, plane)));

  const { first, members, leftOut } = shareARoute(tracks);
  const { route, matches } = consensus(first, members);
  const place = (at: { lat: number; lon: number }) => distancesAt(route, plane, at);

  const spans = matches.map(reach);
  let start: number;
  let length: number;
  if (route.closed) {
    length = route.length;
    start = options.startAt ? place(options.startAt)[0]! : lapLine(spans[0]!, length);
  } else {
    const low = Math.max(...spans.map((s) => s[0]));
    const high = Math.min(...spans.map((s) => s[1]));
    // Step in from the ends, where people are still setting off or slowing down.
    const margin = Math.min(15, (high - low) * 0.05);
    start = options.startAt ? place(options.startAt)[0]! : low + margin;
    length = (options.finishAt ? place(options.finishAt).at(-1)! : high - margin) - start;
  }
  if (!(length >= SHORTEST_ROUTE)) throw new RaceError('These recordings share too little of the same route to race.');

  const laps = spans.map((span) => (route.closed ? lapOrigins(span, start, length) : [start]));
  const attemptsInLine = route.closed ? laps.reduce((n, l) => n + l.length, 0) : members.length;
  if (attemptsInLine < 2) throw new RaceError('Only one attempt was found. A race needs at least two.');

  const attempts: Attempt[] = [];
  members.forEach((track, i) => {
    const session = readSession(track, route, matches[i]!, { draws: options.draws, attempts: attemptsInLine });
    if (!session) {
      leftOut.push({ name: track.name, why: 'Too little of it is on the route.' });
      return;
    }
    laps[i]!.forEach((origin, k) => {
      const many = laps[i]!.length > 1;
      attempts.push({
        id: many ? `${track.id}#${k + 1}` : track.id,
        name: many ? `Lap ${k + 1}` : track.name,
        lap: many ? k + 1 : null,
        session,
        origin,
      });
    });
  });
  return { plane, route, attempts, start, length, leftOut };
}

/** Seconds from the start line to a line `distance` metres on, one value per draw. */
export function elapsed(attempt: Attempt, distance: number): Float64Array | null {
  const from = attempt.session.crossing(attempt.origin);
  const to = attempt.session.crossing(attempt.origin + distance);
  return from && to ? to.map((v, i) => v - from[i]!) : null;
}

export interface Line {
  distance: number;
  times: { attempt: Attempt; elapsed: Range }[];
  /** The verdict between any two attempts at this line. */
  gap(first: Attempt, second: Attempt): Gap;
}

/** Everything that can be said at one line across the route. */
export function atLine(race: Race, distance: number): Line {
  const draws = new Map<Attempt, Float64Array>();
  for (const attempt of race.attempts) {
    const values = elapsed(attempt, distance);
    if (values) draws.set(attempt, values);
  }
  return {
    distance,
    times: [...draws]
      .map(([attempt, values]) => ({ attempt, elapsed: rangeOf(values) }))
      .sort((a, b) => a.elapsed.mid - b.elapsed.mid),
    gap(first, second) {
      const a = draws.get(first);
      const b = draws.get(second);
      if (!a || !b) throw new RaceError('That attempt never reached this line.');
      return gapBetween(a, b);
    },
  };
}

/** Keeps the largest set of recordings that follow one line the same way. */
function shareARoute(tracks: readonly Track[]): { first: Route; members: Track[]; leftOut: Race['leftOut'] } {
  let top: { first: Route; members: Track[] } | null = null;
  // A long silence hides the road, so begin from the recording with the fewest.
  const steadiest = [...tracks].sort((a, b) => longestSilence(a) - longestSilence(b));
  for (const candidate of steadiest) {
    if (top && top.members.length === tracks.length) break;
    const loop = findLoop(candidate);
    const first = loop ? new Route(loop.ring, true) : new Route(byDistance(candidate), false);
    if (first.length < SHORTEST_ROUTE) continue;
    const members = tracks.filter((t) => t === candidate || follows(match(t, first), first));
    if (!top || members.length > top.members.length) top = { first, members };
  }
  if (!top) throw new RaceError('These recordings are too short to race.');
  const kept = new Set(top.members);
  return {
    ...top,
    leftOut: tracks.filter((t) => !kept.has(t)).map((t) => ({ name: t.name, why: 'It follows a different route.' })),
  };
}

function longestSilence(track: Track): number {
  let longest = 0;
  for (let i = 1; i < track.t.length; i++) longest = Math.max(longest, track.t[i]! - track.t[i - 1]!);
  return longest;
}

/** Whether a track goes the same way along most of a route, without straying. */
function follows(m: Match, route: Route): boolean {
  const [low, high] = reach(m);
  return m.onRoute > 0.6 && m.offset < 25 && high - low > 0.6 * route.length;
}

/** First and last distance that a matched track reaches. */
function reach(m: Match): [number, number] {
  const on = m.s.filter((s) => !Number.isNaN(s));
  return on.length === 0 ? [0, 0] : [on[0]!, on.at(-1)!];
}

/** A lap line that fits in as many full laps as the recording holds. */
function lapLine([low, high]: [number, number], lap: number): number {
  const laps = Math.max(1, Math.floor((high - low + OVERRUN) / lap));
  return low + (high - low - laps * lap) / 2;
}

/** Where each full lap begins. A few metres short at either end still counts. */
function lapOrigins([low, high]: [number, number], start: number, lap: number): number[] {
  const out: number[] = [];
  for (let k = Math.ceil((low - OVERRUN + 2 - start) / lap); start + (k + 1) * lap <= high + OVERRUN - 2; k++) out.push(start + k * lap);
  return out;
}

/**
 * Every distance at which the route passes a place on the ground, in order. A
 * loop recorded once passes its own start line again at the end, so a place can
 * mean more than one distance.
 */
export function distancesAt(route: Route, plane: Plane, at: { lat: number; lon: number }): number[] {
  const p = plane.to(at.lat, at.lon);
  const here = new Float64Array(4);
  const passes: { s: number; d: number }[] = [];
  let inside = false;
  for (let s = 0; s <= route.length; s += 0.5) {
    route.sample(s, here);
    const d = Math.hypot(here[0]! - p.x, here[1]! - p.y);
    if (d > 30) inside = false;
    else if (!inside) {
      inside = true;
      passes.push({ s, d });
    } else if (d < passes.at(-1)!.d) passes[passes.length - 1] = { s, d };
  }
  if (passes.length === 0) throw new RaceError('That line is not on the route.');
  return passes.map((pass) => pass.s);
}
