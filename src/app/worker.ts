import { setUpRace } from '../engine/race';
import { type RouteGroup, sortIntoRoutes } from '../engine/sort';
import { RaceError } from '../engine/types';
import { FileError, LARGEST_FILE, readFile } from '../import/read';
import { unzip } from '../import/unzip';
import { looksLikeBackup, readBackup, writeBackup } from './backup';
import { DEMOS, type DemoName, demoRecordings } from './demo/races';
import { namesFor } from './names';
import { database, recordingOf, type Saved } from './store';
import { DRAWS, type RaceView, viewOf } from './view';

/**
 * All the heavy work, away from the page: reading files, sorting them into
 * routes and working out races. Files go from the disk to this worker to the
 * device's own database. Nothing here can reach the network.
 */
export interface Jobs {
  demo: { ask: DemoName; answer: RaceView };
  add: { ask: File[]; answer: Added };
  sort: { ask: null; answer: Sorted };
  race: { ask: string[]; answer: RaceView };
  backup: { ask: null; answer: Blob };
}
export type Ask = { [K in keyof Jobs]: { job: K; what: Jobs[K]['ask'] } }[keyof Jobs];
export type Answer = { ok: true; answer: Jobs[keyof Jobs]['answer'] } | { ok: false; why: string };

export interface Added {
  /** Recordings that are new to this device. */
  added: string[];
  /** Files whose recording was already here. */
  same: string[];
  failed: { file: string; why: string }[];
}
export interface Sorted {
  groups: RouteGroup[];
  unusable: { id: string; why: string }[];
}

/** More than this at once is likelier to be a mistake than a wish. */
const MOST_FILES = 300;
/** The newest recordings of a route that race together. */
export const MOST_RACED = 30;
const LARGEST_BACKUP = 400 * 1024 * 1024;

const work: { [K in keyof Jobs]: (what: Jobs[K]['ask']) => Jobs[K]['answer'] | Promise<Jobs[K]['answer']> } = {
  demo(name) {
    const { recordings, options } = demoRecordings(DEMOS[name]);
    return viewOf(setUpRace(recordings, options), true);
  },

  async add(files) {
    const out: Added = { added: [], same: [], failed: [] };
    if (files.length > MOST_FILES) throw new FileError(`That is ${files.length} files. Trackr takes up to ${MOST_FILES} at a time.`);
    const db = await database();
    for (const file of files) {
      try {
        const saved = await readOne(file, async (backup) => {
          const change = db.transaction(['recordings', 'old'], 'readwrite');
          await Promise.all([...backup.old.map((w) => change.objectStore('old').put(w)), change.done]);
        });
        for (const one of saved) {
          if (await db.getKey('recordings', one.id)) out.same.push(one.file);
          else {
            await db.put('recordings', one);
            out.added.push(one.id);
          }
        }
      } catch (error) {
        out.failed.push({ file: file.name, why: reason(error) });
      }
    }
    return out;
  },

  async sort() {
    const db = await database();
    const of = (await db.getAllKeys('recordings')).join();
    const known = await db.get('sorted', 'latest');
    if (known?.of === of) return known;
    const all = await db.getAll('recordings');
    const sorted = sortIntoRoutes(all.map((s) => recordingOf(s, s.file)));
    await db.put('sorted', { of, ...sorted }, 'latest');
    return sorted;
  },

  async race(ids) {
    const db = await database();
    const found = (await Promise.all(ids.map((id) => db.get('recordings', id)))).filter((s) => s !== undefined);
    if (found.length === 0) throw new RaceError('Those recordings are no longer on this device.');
    const recent = found.sort((a, b) => a.began - b.began).slice(-MOST_RACED);
    const names = namesFor(recent);
    const race = setUpRace(recent.map((s) => recordingOf(s, names.get(s.id)!)), { draws: DRAWS });
    return viewOf(race, recent.some((s) => s.simulated));
  },

  async backup() {
    const db = await database();
    return new Blob([writeBackup(await db.getAll('recordings'), await db.getAll('old'))], { type: 'application/json' });
  },
};

async function readOne(file: File, restore: (backup: NonNullable<ReturnType<typeof readBackup>>) => Promise<void>): Promise<Saved[]> {
  const start = await file.slice(0, 200).text();
  if (looksLikeBackup(start)) {
    if (file.size > LARGEST_BACKUP) throw new FileError(`${file.name} is too large to be a Trackr backup.`);
    const backup = readBackup(await file.text());
    if (!backup) throw new FileError(`${file.name} is a damaged Trackr backup, so nothing in it was used.`);
    await restore(backup);
    return backup.recordings;
  }
  if (file.size > LARGEST_FILE) throw new FileError(`${file.name} is too large. The limit is 40 MB.`);
  const { fixes, simulated = false } = readFile(file.name, await unzip(file.name, new Uint8Array(await file.arrayBuffer())));
  const pick = (get: (f: (typeof fixes)[number]) => number) => Float64Array.from(fixes, get);
  const [t, lat, lon] = [pick((f) => f.t), pick((f) => f.lat), pick((f) => f.lon)];
  const hash = await crypto.subtle.digest('SHA-256', await new Blob([t, lat, lon]).arrayBuffer());
  const id = [...new Uint8Array(hash, 0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return [{ id, name: null, file: file.name, began: t.reduce((a, b) => Math.min(a, b), Infinity), added: Date.now() / 1000, simulated, t, lat, lon }];
}

/** Only errors written for people are shown to them. */
function reason(error: unknown): string {
  if (error instanceof FileError || error instanceof RaceError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'This device has no room left for Trackr to save it.';
  console.error(error);
  return 'Something went wrong inside Trackr while reading it.';
}

self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  const post = (answer: Answer, give: Transferable[] = []) => (self as unknown as Worker).postMessage(answer, give);
  try {
    const answer = await (work[data.job] as (what: unknown) => Promise<Jobs[keyof Jobs]['answer']>)(data.what);
    const give = 'runs' in answer ? [answer.road.buffer, ...answer.runs.flatMap((r) => [r.times.buffer, r.middle.buffer, r.misled.buffer])] : [];
    post({ ok: true, answer }, give as Transferable[]);
  } catch (error) {
    const blocked = error instanceof DOMException && ['InvalidStateError', 'SecurityError', 'UnknownError'].includes(error.name);
    post({ ok: false, why: blocked ? 'This browser won’t let Trackr save files here. A private window can cause that.' : reason(error) });
  }
};
