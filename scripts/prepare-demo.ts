/**
 * Works out the demo races ahead of time, so the page can start at once:
 *   npm run demo
 * They go through the same engine as any file. tests/prepared.test.ts fails if
 * what is saved here ever stops matching what the engine says.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { DEMOS, type DemoName, demoRecordings } from '../src/app/demo/races';
import { pack } from '../src/app/pack';
import { viewOf } from '../src/app/view';
import { setUpRace } from '../src/engine/race';

mkdirSync('public/demo', { recursive: true });
for (const name of Object.keys(DEMOS) as DemoName[]) {
  const { recordings, options } = demoRecordings(DEMOS[name]);
  const bytes = gzipSync(pack(viewOf(setUpRace(recordings, options), true)), { level: 9 });
  writeFileSync(`public/demo/${name}.race`, bytes);
  console.log(`${name}: ${(bytes.length / 1024).toFixed(0)} KB`);
}
