import type { Plane } from './plane';
import type { Route } from './route';
import type { Session } from './session';
import { RaceError } from './types';

/** Lines move by at most this share of the race. */
const FURTHEST_MOVE = 0.1;
/** A line that moves stops this far inside the recording, in metres. People slow down at the very end. */
const INSIDE = 10;
/** Sections shorter than this say more about GPS than about running. */
export const SHORTEST_ROUTE = 150;

type Place = { lat: number; lon: number };

/**
 * Every distance at which the route passes a place on the ground, in order. A
 * loop recorded once passes its own start line again at the end, so a place can
 * mean more than one distance.
 */
export function distancesAt(route: Route, plane: Plane, at: Place): number[] {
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
  return passes.map((pass) => pass.s);
}

/**
 * Finds a start and a finish on an open route.
 *
 * Out-and-back routes and single loops finish where they start. If the
 * recordings stop short, the only place left that matches the finish is the
 * start, and the race would have no length. The route's own end is meant then,
 * as long as it isn't far from the place that was asked for.
 */
export function linesAt(route: Route, plane: Plane, startAt: Place, finishAt: Place): { start: number; finish: number } {
  const end = (s: number, place: Place) => {
    const at = new Float64Array(4);
    route.sample(s, at);
    const p = plane.to(place.lat, place.lon);
    return Math.hypot(at[0]! - p.x, at[1]! - p.y) < FURTHEST_MOVE * route.length ? s : undefined;
  };
  const starts = [distancesAt(route, plane, startAt)[0], end(0, startAt)];
  const finishes = [distancesAt(route, plane, finishAt).at(-1), end(route.length, finishAt)];
  for (const start of starts) {
    for (const finish of finishes) {
      if (start !== undefined && finish !== undefined && finish - start >= SHORTEST_ROUTE) return { start, finish };
    }
  }
  throw new RaceError("That start and finish don't both lie on the route these recordings share.");
}

/**
 * Brings the lines of an open route in to the stretch every recording covers.
 * Nobody is timed over ground they weren't recorded on. A recording that would
 * cost the others too much of the race is named in `short` instead.
 */
export function bringIn(sessions: readonly Session[], start: number, finish: number): { start: number; finish: number; short: Set<Session> } {
  const cost = (s: Session) => Math.max(0, s.from - start) + Math.max(0, finish - s.to);
  const short = new Set(sessions.filter((s) => cost(s) > FURTHEST_MOVE * (finish - start)));
  const kept = sessions.filter((s) => !short.has(s));
  // Just past the last fix is good enough to keep a line, but not to choose one.
  const starts = kept.every((s) => s.from <= start);
  const finishes = kept.every((s) => s.to >= finish);
  return {
    start: starts ? start : Math.max(start, ...kept.map((s) => s.recorded.from + INSIDE)),
    finish: finishes ? finish : Math.min(finish, ...kept.map((s) => s.recorded.to - INSIDE)),
    short,
  };
}

/** Where each full lap begins on one recording, for a start line at `start`. */
export function lapOrigins(session: { from: number; to: number }, start: number, lap: number): number[] {
  const out: number[] = [];
  for (let k = Math.ceil((session.from - start) / lap); start + (k + 1) * lap <= session.to; k++) out.push(start + k * lap);
  return out;
}

/** Moves a loop's start line as little as possible, and only where that saves a lap. */
export function saveLaps(sessions: readonly Session[], start: number, lap: number): number {
  const count = (at: number) => sessions.reduce((n, s) => n + lapOrigins(s.recorded, at, lap).length, 0);
  let best = start;
  let most = sessions.reduce((n, s) => n + lapOrigins(s, start, lap).length, 0);
  for (let d = 1; d <= FURTHEST_MOVE * lap; d++) {
    for (const at of [start + d, start - d]) {
      const n = count(at);
      if (n > most) [best, most] = [at, n];
    }
  }
  return best;
}
