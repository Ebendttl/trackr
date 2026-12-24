import { clean, middle, thin } from './clean';
import { consensus } from './consensus';
import { byDistance, findLoop } from './laps';
import { match, type Match } from './match';
import { bringIn, distancesAt, lapOrigins, linesAt, saveLaps, SHORTEST_ROUTE } from './place';
import { Plane } from './plane';
import { Route } from './route';
import { OVERRUN, readSession, type Session } from './session';
import { RaceError, type Recording, type Track } from './types';
import { type Gap, gapBetween, rangeOf, type Range } from './verdict';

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
  /** Metres each line was moved from where it was asked for, to stay on recorded ground. */
  moved: { start: number; finish: number };
  leftOut: { name: string; why: string }[];
}

export interface RaceOptions {
  draws?: number;
  /** Places on the ground for the lines. A loop needs only a start, an open route needs both. */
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

  const spans = matches.map(reach);
  let start: number;
  let length: number;
  if (route.closed) {
    length = route.length;
    start = lapLine(spans[0]!, length);
    if (options.startAt) {
      const asked = distancesAt(route, plane, options.startAt)[0];
      if (asked === undefined) throw new RaceError('That line is not on the route.');
      start = asked;
    }
  } else if (options.startAt && options.finishAt) {
    const lines = linesAt(route, plane, options.startAt, options.finishAt);
    start = lines.start;
    length = lines.finish - start;
  } else {
    const low = Math.max(...spans.map((s) => s[0]));
    const high = Math.min(...spans.map((s) => s[1]));
    // Step in from the ends, where people are still setting off or slowing down.
    const margin = Math.min(15, (high - low) * 0.05);
    start = low + margin;
    length = high - margin - start;
  }
  if (!(length >= SHORTEST_ROUTE)) throw new RaceError('These recordings share too little of the same route to race.');

  const likely = route.closed ? spans.reduce((n, [low, high]) => n + Math.max(1, Math.round((high - low) / length)), 0) : members.length;
  const read: { track: Track; session: Session }[] = [];
  members.forEach((track, i) => {
    const session = readSession(track, route, matches[i]!, { draws: options.draws, attempts: likely });
    if (session) read.push({ track, session });
    else leftOut.push({ name: track.name, why: 'Too little of it is on the route.' });
  });

  const asked = { start, finish: start + length };
  const sessions = read.map((r) => r.session);
  let short = new Set<Session>();
  if (route.closed) start = saveLaps(sessions, start, length);
  else {
    const line = bringIn(sessions, start, start + length);
    ({ start, short } = line);
    length = line.finish - start;
  }
  const moved = { start: Math.abs(start - asked.start), finish: Math.abs(start + length - asked.finish) };

  const attempts: Attempt[] = [];
  for (const { track, session } of read) {
    const origins = short.has(session) ? [] : route.closed ? lapOrigins(session, start, length) : [start];
    if (origins.length === 0) leftOut.push({ name: track.name, why: "It doesn't cover the whole race." });
    const many = origins.length > 1;
    origins.forEach((origin, k) => {
      attempts.push({
        id: many ? `${track.id}#${k + 1}` : track.id,
        name: many ? `Lap ${k + 1}` : track.name,
        lap: many ? k + 1 : null,
        session,
        origin,
      });
    });
  }
  if (attempts.length < 2) throw new RaceError('Only one attempt was found. A race needs at least two.');
  return { plane, route, attempts, start, length, moved, leftOut };
}

/** Seconds from the start line to a line `distance` metres on, one value per draw. */
export function elapsed(attempt: Attempt, distance: number): Float64Array | null {
  const from = attempt.session.crossing(attempt.origin);
  const to = attempt.session.crossing(attempt.origin + distance);
  return from && to ? to.map((v, i) => v - from[i]!) : null;
}

/** Why a verdict deserves less trust than usual. */
export type Caution = 'jump' | 'moved line';
/** From this chance upwards, a jump near a line is worth telling people about. */
const WORTH_SAYING = 0.03;

export function cautionsFor(moved: Race['moved'], misled: number): Caution[] {
  return [...(misled >= WORTH_SAYING ? (['jump'] as const) : []), ...(moved.start + moved.finish > 0 ? (['moved line'] as const) : [])];
}

export interface Line {
  distance: number;
  times: { attempt: Attempt; elapsed: Range }[];
  /** The verdict between any two attempts at this line. */
  gap(first: Attempt, second: Attempt): Gap & { cautions: Caution[] };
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
      const misled = Math.max(...[first, second].flatMap((x) => [x.session.misled(x.origin), x.session.misled(x.origin + distance)]));
      return { ...gapBetween(a, b, race.moved.start + race.moved.finish > 0), cautions: cautionsFor(race.moved, misled) };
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

export function longestSilence(track: Track): number {
  let longest = 0;
  for (let i = 1; i < track.t.length; i++) longest = Math.max(longest, track.t[i]! - track.t[i - 1]!);
  return longest;
}

/** Whether a track goes the same way along most of a route, without straying. */
export function follows(m: Match, route: Route): boolean {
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
