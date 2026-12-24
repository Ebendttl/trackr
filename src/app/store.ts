import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { RouteGroup } from '../engine/sort';
import type { Recording } from '../engine/types';

/** A recording as it is kept on this device. */
export interface Saved {
  /** Made from the positions themselves, so the same file can't be added twice. */
  id: string;
  /** What its owner calls it, once they have named it. */
  name: string | null;
  file: string;
  /** When it was recorded and when it was added, in seconds since 1970. */
  began: number;
  added: number;
  simulated: boolean;
  t: Float64Array;
  lat: Float64Array;
  lon: Float64Array;
}

/** A workout typed into the old Trackr. It has no recorded track. */
export interface OldWorkout {
  id: string;
  type: string;
  date: string;
  kilometres: number;
  minutes: number;
  notes: string;
}

/** What the pages need to list a recording, without its positions. */
export type Listed = Omit<Saved, 't' | 'lat' | 'lon'> & { positions: number };

interface Schema extends DBSchema {
  recordings: { key: string; value: Saved };
  old: { key: string; value: OldWorkout };
  /** Routes already sorted out, for one exact set of recordings. */
  sorted: { key: 'latest'; value: { of: string; groups: RouteGroup[]; unusable: { id: string; why: string }[] } };
}

let opened: Promise<IDBPDatabase<Schema>> | null = null;

export function database(): Promise<IDBPDatabase<Schema>> {
  opened ??= openDB<Schema>('trackr', 1, {
    upgrade(db) {
      db.createObjectStore('recordings', { keyPath: 'id' });
      db.createObjectStore('old', { keyPath: 'id' });
      db.createObjectStore('sorted');
    },
    // Another tab is deleting or upgrading. Let go, and open again when next needed.
    blocking(_now, _next, event) {
      (event.target as IDBDatabase).close();
      opened = null;
    },
    terminated() {
      opened = null;
    },
  });
  return opened;
}

export const recordingOf = (saved: Saved, name: string): Recording => ({
  id: saved.id,
  name,
  simulated: saved.simulated,
  fixes: Array.from(saved.t, (t, i) => ({ t, lat: saved.lat[i]!, lon: saved.lon[i]! })),
});

export async function list(): Promise<Listed[]> {
  const all = await (await database()).getAll('recordings');
  return all.map(({ t, lat: _lat, lon: _lon, ...rest }) => ({ ...rest, positions: t.length })).sort((a, b) => a.began - b.began);
}

export async function rename(id: string, name: string): Promise<void> {
  const db = await database();
  const change = db.transaction('recordings', 'readwrite');
  const saved = await change.store.get(id);
  if (saved) await change.store.put({ ...saved, name: name.trim().slice(0, 24) || null });
  await change.done;
}

export async function remove(ids: readonly string[]): Promise<void> {
  const change = (await database()).transaction('recordings', 'readwrite');
  await Promise.all([...ids.map((id) => change.store.delete(id)), change.done]);
}

export const oldWorkouts = async () => (await database()).getAll('old');

/** Empties everything Trackr has kept on this device. */
export async function removeEverything(): Promise<void> {
  const change = (await database()).transaction(['recordings', 'old', 'sorted'], 'readwrite');
  await Promise.all([change.objectStore('recordings').clear(), change.objectStore('old').clear(), change.objectStore('sorted').clear(), change.done]);
}
