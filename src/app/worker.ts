import { setUpRace } from '../engine/race';
import { DEMOS, type DemoName, demoRecordings } from './demo/races';
import { type RaceView, viewOf } from './view';

/** Works races out away from the page, so nothing on it ever stutters. */
export type Ask = { demo: DemoName };
export type Answer = { ok: true; view: RaceView; milliseconds: number } | { ok: false; why: string };

const post = (answer: Answer, give: Transferable[] = []) => (self as unknown as Worker).postMessage(answer, give);

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  const began = performance.now();
  try {
    const { recordings, options } = demoRecordings(DEMOS[data.demo]);
    const view = viewOf(setUpRace(recordings, options), true);
    const give = [view.road.buffer, ...view.runs.flatMap((r) => [r.times.buffer, r.middle.buffer, r.misled.buffer])];
    post({ ok: true, view, milliseconds: performance.now() - began }, give as Transferable[]);
  } catch (error) {
    post({ ok: false, why: error instanceof Error ? error.message : 'Something went wrong while working out the race.' });
  }
};
