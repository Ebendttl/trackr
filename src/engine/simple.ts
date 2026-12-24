import type { Attempt, Race } from './race';
import type { Recording } from './types';

/**
 * The simple method, for comparison: take the recorded point nearest each line
 * and subtract the times. This is how a gap gets worked out when nobody asks how
 * good the points are. It is given our matching, so it never picks the wrong lap.
 */
export function simpleElapsed(race: Race, attempt: Attempt, recording: Recording, distance: number): number {
  const from = nearestTime(race, attempt, recording, attempt.origin);
  return nearestTime(race, attempt, recording, attempt.origin + distance) - from;
}

function nearestTime(race: Race, attempt: Attempt, recording: Recording, s: number): number {
  const line = new Float64Array(4);
  race.route.sample(s, line);
  const about = attempt.session.crossing(s);
  const middle = about ? about.slice().sort()[about.length >> 1]! : NaN;
  let best = Infinity;
  let found = NaN;
  for (const fix of recording.fixes) {
    if (Math.abs(fix.t - middle) > 45) continue;
    const p = race.plane.to(fix.lat, fix.lon);
    const d = Math.hypot(p.x - line[0]!, p.y - line[1]!);
    if (d < best) [best, found] = [d, fix.t];
  }
  return found;
}
