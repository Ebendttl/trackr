import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DEMOS, type DemoName, demoRecordings } from '../src/app/demo/races';
import { pack, unpack } from '../src/app/pack';
import { compare, viewOf } from '../src/app/view';
import { wordsFor } from '../src/app/words';
import { setUpRace } from '../src/engine/race';

/** The page opens on races worked out in advance. They must be exactly what the engine says today. */
describe.each(Object.keys(DEMOS) as DemoName[])('prepared race "%s"', (name) => {
  const saved = new Uint8Array(gunzipSync(readFileSync(`public/demo/${name}.race`)));
  const { recordings, options } = demoRecordings(DEMOS[name]);
  const fresh = viewOf(setUpRace(recordings, options), true);

  it('is what the engine works out now. If not, run: npm run demo', () => {
    expect(Buffer.compare(saved, pack(fresh))).toBe(0);
  });

  it('is marked as simulated, and says where recordings began and ended', () => {
    const view = unpack(saved);
    expect(view.simulated).toBe(true);
    expect(view.ends.length).toBeGreaterThanOrEqual(4);
  });

  it('gives the same words as before it was packed', () => {
    const view = unpack(saved);
    for (const distance of [view.length / 3, view.length]) {
      for (const [i, j] of [[0, 1], [0, view.runs.length - 1]] as const) {
        const say = (v: typeof view) => wordsFor(compare(v, v.runs[i]!, v.runs[j]!, distance));
        expect(say(view).headline).toBe(say(fresh).headline);
        expect(say(view).odds).toBe(say(fresh).odds);
      }
    }
  });
});
