/**
 * Checks the engine against a stopwatch. Reads recordings from outside the repo
 * and prints times only: no places, so its output is safe to show.
 *
 *   npx tsx scripts/check-real.ts [folder]      default: ../trackr-data
 *
 * Each recording needs a stopwatch file with the same name, such as
 * `track.gpx` and `track.csv`, holding one lap time a line, in order:
 *
 *   1:32.4
 *   1:29.8
 *
 * An optional `track.json` can say where the stopwatch was pressed:
 *   { "startAt": { "lat": 0, "lon": 0 } }
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, parse } from 'node:path';
import { atLine, setUpRace } from '../src/engine/race';
import { readXmlFile } from '../src/import/read';

/** Spread of one press of the button, in seconds. A lap has two. */
const PRESS = 0.2;

const folder = process.argv[2] ?? join(homedir(), 'portfolio-projects/trackr-data');
if (!existsSync(folder)) {
  console.log(`There is no ${folder}, so nothing real was checked.`);
  process.exit(0);
}

let held = 0;
let pairs = 0;
for (const file of readdirSync(folder).filter((f) => /\.(gpx|tcx)$/i.test(f))) {
  const base = join(folder, parse(file).name);
  if (!existsSync(`${base}.csv`)) {
    console.log(`${file}: no stopwatch times beside it, skipped`);
    continue;
  }
  const watch = readFileSync(`${base}.csv`, 'utf8').split(/\r?\n/).map(seconds).filter((v) => v !== null);
  const options = existsSync(`${base}.json`) ? JSON.parse(readFileSync(`${base}.json`, 'utf8')) : {};
  try {
    const race = setUpRace([readXmlFile(file, readFileSync(join(folder, file), 'utf8'))], options);
    console.log(`\n${file}: ${race.attempts.length} laps found, ${watch.length} on the stopwatch, lap length ${race.route.length.toFixed(0)} m`);
    if (race.attempts.length !== watch.length) {
      console.log('  The counts differ, so the laps cannot be paired up. Say where the watch was pressed in a .json file.');
      continue;
    }
    const line = atLine(race, race.length);
    for (let i = 0; i + 1 < watch.length; i++) {
      const gap = line.gap(race.attempts[i]!, race.attempts[i + 1]!);
      const truth = watch[i + 1]! - watch[i]!;
      // The gap between neighbours uses three presses, the middle one twice.
      const doubt = 1.645 * PRESS * Math.sqrt(6);
      const half = (gap.seconds.high - gap.seconds.low) / 2;
      const ok = Math.abs(truth - gap.seconds.mid) <= Math.hypot(half, doubt);
      pairs++;
      if (ok) held++;
      const verdict = gap.winner ? `lap ${gap.winner === 'first' ? i + 1 : i + 2} faster` : 'too close to call';
      console.log(`  lap ${i + 2} minus lap ${i + 1}: ${signed(gap.seconds.mid)} s (${signed(gap.seconds.low)} to ${signed(gap.seconds.high)}), stopwatch ${signed(truth)} s, ${ok ? 'agrees' : 'DISAGREES'}, ${verdict}`);
    }
  } catch (error) {
    console.log(`${file}: ${error instanceof Error ? error.message : error}`);
  }
}
console.log(`\n${held} of ${pairs} gaps agree with the stopwatch, allowing for reaction time.`);
console.log('About 90% should over many sessions. Neighbouring gaps share a lap, so one badly recorded lap can spoil two, and a single session proves little.');

function seconds(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
}

function signed(v: number): string {
  return `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
}
