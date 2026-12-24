import type { Plane } from './plane';
import { type Fix, type Recording, type Track, RaceError } from './types';

/** Doubt about a single fix, in metres, before it looks like a jump. */
const WOBBLE = 7;
/** After this long away, the new place is believed: the old one was wrong, or the runner moved. */
const BELIEVE_AFTER = 45;

/**
 * Orders the fixes, drops repeats and removes jumps: places the athlete couldn't
 * have reached in the time, until the track comes back to somewhere they could.
 * It never moves a fix or invents one. Errors that look plausible are the error
 * model's job, not the cleaner's.
 */
export function clean(recording: Recording, plane: Plane): Track {
  const sorted = recording.fixes
    .filter((f) => Number.isFinite(f.t) && Math.abs(f.lat) <= 90 && Math.abs(f.lon) <= 180 && !(f.lat === 0 && f.lon === 0))
    .sort((a, b) => a.t - b.t);
  const kept: Fixed[] = [];
  for (const f of sorted) {
    const last = kept.at(-1);
    if (last && f.t - last.t < 0.2) continue;
    kept.push({ t: f.t, ...plane.to(f.lat, f.lon) });
  }

  const apart = (a: Fixed, b: Fixed) => Math.hypot(b.x - a.x, b.y - a.y);
  const typical = Math.max(1, median(kept.slice(1).map((p, i) => apart(kept[i]!, p) / (p.t - kept[i]!.t))));
  const reachable = (a: Fixed, b: Fixed) => apart(a, b) <= 1.8 * typical * (b.t - a.t) + WOBBLE;
  // Begin from a fix that the next few agree with, in case the first is the jump.
  const first = kept.findIndex((p, i) => [1, 2, 3].every((k) => !kept[i + k] || reachable(p, kept[i + k]!)));
  const out: Fixed[] = [];
  const jumps: number[] = kept.slice(0, Math.max(0, first)).map((p) => p.t);
  for (const here of kept.slice(Math.max(0, first))) {
    const last = out.at(-1);
    if (!last || reachable(last, here) || here.t - last.t > BELIEVE_AFTER) out.push(here);
    else jumps.push(here.t);
  }
  if (out.length < 10) throw new RaceError(`${recording.name} has too few usable positions to race.`);

  return {
    id: recording.id,
    name: recording.name,
    t: Float64Array.from(out, (p) => p.t),
    x: Float64Array.from(out, (p) => p.x),
    y: Float64Array.from(out, (p) => p.y),
    jumps,
  };
}

/**
 * Keeps one fix every few seconds. Neighbours a second apart share nearly all
 * their error, so dropping them loses almost no knowledge and most of the work.
 */
export function thin(track: Track, seconds = 2.6): Track {
  const keep: number[] = [];
  for (let i = 0; i < track.t.length; i++) {
    const last = keep.at(-1);
    if (last === undefined || i === track.t.length - 1 || track.t[i]! - track.t[last]! >= seconds) keep.push(i);
  }
  const take = (values: Float64Array) => Float64Array.from(keep, (i) => values[i]!);
  return { ...track, t: take(track.t), x: take(track.x), y: take(track.y) };
}

type Fixed = { t: number; x: number; y: number };

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The middle of every fix, used to centre the shared plane. */
export function middle(fixes: readonly Fix[]): { lat: number; lon: number } {
  return { lat: median(fixes.map((f) => f.lat)), lon: median(fixes.map((f) => f.lon)) };
}
