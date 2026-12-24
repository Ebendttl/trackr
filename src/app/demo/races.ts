import type { Recording } from '../../engine/types';
import type { RaceOptions } from '../../engine/race';
import { DRAWS } from '../view';
import { type Force, simulate } from '../../sim/world';

/**
 * The made-up races the page can show. They come from the same simulator as the
 * exams and go through the same engine as a real file. Nothing about the answer
 * is written here.
 */
export interface Demo {
  seed: string;
  title: string;
  /** In the order the recordings were made. Laps name themselves. */
  names?: string[];
  force?: Force;
  /** Which two are compared first, by name. */
  first: string;
  second: string;
}

export const DEMOS = {
  three: {
    seed: 'demo/5958',
    title: 'Three runs round a park',
    names: ['Tuesday', 'Thursday', 'Sunday'],
    first: 'Sunday',
    second: 'Tuesday',
  },
  ten: {
    seed: 'demo/laps-15',
    title: 'Ten laps in one recording',
    force: { race: 'laps', attempts: 10 },
    first: 'Lap 10',
    second: 'Lap 9',
  },
} as const satisfies Record<string, Demo>;

export type DemoName = keyof typeof DEMOS;

export function demoRecordings(demo: Demo): { recordings: Recording[]; options: RaceOptions } {
  const world = simulate(demo.seed, false, demo.force);
  return {
    recordings: world.recordings.map((r, i) => ({ ...r, name: demo.names?.[i] ?? r.name })),
    options: { draws: DRAWS, startAt: world.startAt, finishAt: world.finishAt },
  };
}
