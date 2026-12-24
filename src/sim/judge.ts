import { type Attempt, atLine, elapsed, type Race, setUpRace } from '../engine/race';
import { simpleElapsed } from '../engine/simple';
import { type Closeness, type Force, simulate, type SimulatedRace } from './world';

/** What happened to one pair of attempts whose true gap is known. */
export interface Pair {
  kind: 'separate' | 'laps';
  closeness: Closeness;
  conditions: string[];
  /** True seconds by which the second attempt was slower. */
  truth: number;
  low: number;
  mid: number;
  high: number;
  winner: 'first' | 'second' | null;
  /** Stated chance that the first was the faster. */
  odds: number;
  /** Worst chance, over the four crossings, that a jump misled the engine. */
  misled: number;
  simple: number;
}

export interface Judged {
  seed: string;
  /** Null when the race went through. */
  refused: string | null;
  pairs: Pair[];
  /** Gap coverage at a random line partway along, one pair a race. */
  midway: { truth: number; low: number; high: number } | null;
  /** Metres the engine moved its lines from where they were asked for. */
  moved: number;
  milliseconds: number;
}

/** How long each attempt really took to a line, which only the simulator can know. */
export function truthsAt(world: SimulatedRace, race: Race, distance: number): (number | null)[] {
  const at = new Float64Array(4);
  return race.attempts.map((a) => {
    const recording = world.recordings.findIndex((r) => r.id === a.session.track.id);
    const cross = (s: number) => {
      race.route.sample(s, at);
      const about = a.session.crossing(s);
      return about && world.truth(recording, at, race.plane, about.slice().sort()[about.length >> 1]!);
    };
    const from = cross(a.origin);
    const to = cross(a.origin + distance);
    return from === null || to === null || !elapsed(a, distance) ? null : to - from;
  });
}

/** Runs one simulated race through the engine and marks it against the truth. */
export function judge(seed: string, exam: boolean, draws: number, force: Force = {}): Judged {
  const world = simulate(seed, exam, force);
  const began = performance.now();
  const base = { seed, pairs: [], midway: null, moved: 0 };
  const done = () => performance.now() - began;
  try {
    const race = setUpRace(world.recordings, { draws, startAt: world.startAt, finishAt: world.finishAt });
    const found = race.attempts.length;
    if (found !== world.attempts) {
      return { ...base, refused: `found ${found} of ${world.attempts} attempts`, milliseconds: done() };
    }
    const recordingOf = (a: Attempt) => world.recordings.find((r) => r.id === a.session.track.id)!;
    const measure = (distance: number) => ({ line: atLine(race, distance), truths: truthsAt(world, race, distance) });

    const finish = measure(race.length);
    if (finish.truths.includes(null)) return { ...base, refused: 'no true crossing near the line', milliseconds: done() };
    const pairs: Pair[] = [];
    const moved = race.moved.start + race.moved.finish;
    for (let i = 0; i + 1 < race.attempts.length; i++) {
      const a = race.attempts[i]!;
      const b = race.attempts[i + 1]!;
      const gap = finish.line.gap(a, b);
      pairs.push({
        kind: world.kind,
        // Runs that are equal between the asked lines aren't quite equal between others.
        closeness: world.closeness === 'equal' && moved > 0 ? 'close' : world.closeness,
        conditions: world.conditions,
        truth: finish.truths[i + 1]! - finish.truths[i]!,
        ...gap.seconds,
        winner: gap.winner,
        odds: gap.firstFaster,
        misled: Math.max(...[a, b].flatMap((x) => [x.session.misled(x.origin), x.session.misled(x.origin + race.length)])),
        simple: simpleElapsed(race, b, recordingOf(b), race.length) - simpleElapsed(race, a, recordingOf(a), race.length),
      });
    }
    let midway: Judged['midway'] = null;
    const part = measure(race.length * (0.2 + 0.6 * fraction(seed)));
    if (part.truths[0] != null && part.truths[1] != null) {
      const { low, high } = part.line.gap(race.attempts[0]!, race.attempts[1]!).seconds;
      midway = { truth: part.truths[1] - part.truths[0], low, high };
    }
    return { seed, refused: null, pairs, midway, moved, milliseconds: done() };
  } catch (error) {
    return { ...base, refused: error instanceof Error ? error.message : String(error), milliseconds: done() };
  }
}

function fraction(seed: string): number {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 1009;
  return h / 1009;
}
