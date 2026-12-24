import type { OldWorkout, Saved } from './store';

/** Everything on this device as one file, which any browser with Trackr can take back in. */
const KIND = 'trackr backup';
const MOST_FIXES = 200_000;

export function writeBackup(recordings: readonly Saved[], old: readonly OldWorkout[]): string {
  return JSON.stringify({
    kind: KIND,
    version: 1,
    recordings: recordings.map(({ t, lat, lon, ...rest }) => ({ ...rest, t: [...t], lat: [...lat], lon: [...lon] })),
    old,
  });
}

export const looksLikeBackup = (text: string) => text.slice(0, 60).includes(`"kind":"${KIND}"`);

/** Reads a backup as if a stranger wrote it: anything missing or out of range is refused. */
export function readBackup(text: string): { recordings: Saved[]; old: OldWorkout[] } | null {
  let all: unknown;
  try {
    all = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(all) || !Array.isArray(all.recordings) || !Array.isArray(all.old)) return null;
  const recordings = all.recordings.map(savedFrom);
  const old = all.old.map(oldFrom);
  if (recordings.includes(null) || old.includes(null)) return null;
  return { recordings: recordings as Saved[], old: old as OldWorkout[] };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const text = (v: unknown, most = 200) => (typeof v === 'string' ? v.slice(0, most) : null);
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function numbers(v: unknown, limit: number): Float64Array | null {
  if (!Array.isArray(v) || v.length > MOST_FIXES) return null;
  return v.every((n) => typeof n === 'number' && Math.abs(n) <= limit) ? Float64Array.from(v as number[]) : null;
}

function savedFrom(v: unknown): Saved | null {
  if (!isObject(v)) return null;
  const [t, lat, lon] = [numbers(v.t, 1e11), numbers(v.lat, 90), numbers(v.lon, 180)];
  const [id, file, began, added] = [text(v.id), text(v.file), number(v.began), number(v.added)];
  if (!t || !lat || !lon || t.length !== lat.length || t.length !== lon.length || t.length === 0) return null;
  if (id === null || file === null || began === null || added === null) return null;
  return { id, file, began, added, name: text(v.name, 24), simulated: v.simulated === true, t, lat, lon };
}

export function oldFrom(v: unknown): OldWorkout | null {
  if (!isObject(v)) return null;
  const [id, type, date] = [text(v.id), text(v.type, 20), text(v.date, 40)];
  const [kilometres, minutes] = [number(v.kilometres), number(v.minutes)];
  if (!id || !type || !date || Number.isNaN(Date.parse(date)) || kilometres === null || minutes === null) return null;
  return { id, type, date, kilometres, minutes, notes: text(v.notes, 2000) ?? '' };
}
