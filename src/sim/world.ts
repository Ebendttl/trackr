import { Plane } from '../engine/plane';
import { between, normals, pick, type Rng, rngFor } from '../engine/random';
import type { Recording } from '../engine/types';
import { type Buildings, type Receiver, record, type Walk } from './receiver';
import { examShapes, type Ground, TUNING } from './routes';

export type Closeness = 'equal' | 'close' | 'clear';

export interface SimulatedRace {
  seed: string;
  kind: 'separate' | 'laps';
  closeness: Closeness;
  /** Plain words for the conditions, for reporting each on its own. */
  conditions: string[];
  recordings: Recording[];
  attempts: number;
  /** The road itself and the plane it was drawn on, for tests that skip finding it. */
  ground: Ground;
  plane: Plane;
  startAt: { lat: number; lon: number };
  finishAt: { lat: number; lon: number };
  /** The time a recording's athlete truly crossed a line, nearest to a guess. */
  truth(recording: number, line: Float64Array, plane: Plane, about: number): number | null;
}

/** Holds chosen conditions still, to see what each one costs. */
export type Force = Partial<Receiver> & {
  setting?: 'open' | 'city';
  pausing?: boolean;
  /** Metres the athlete strays across the road. */
  lane?: number;
  /** How much pace varies within a run, as a share. */
  moods?: number;
  /** Choose the kind of race, and how many attempts it has. */
  race?: 'separate' | 'laps';
  attempts?: number;
};

const DT = 0.25;
/** Metres the athlete covers unrecorded at each end, so every line near the ends has a true time. */
const UNSEEN = 50;
/** Somewhere to put it. Nothing here is a real route. */
const ORIGIN = { lat: 6.6018, lon: 3.3515 };

/** One simulated race. `exam` adds shapes, a receiver and a sport that tuning never sees. */
export function simulate(seed: string, exam: boolean, force: Force = {}): SimulatedRace {
  const rng = rngFor(seed, 'world');
  const anyKind = pick(rng, ['separate', 'laps'] as const);
  const kind = force.race ?? anyKind;
  const closeness = pick(rng, ['equal', 'close', 'clear'] as const);
  const ground = pick<(r: Rng) => Ground>(rng, (exam ? examShapes(seed) : TUNING)[kind])(rng);
  const plane = new Plane(ORIGIN.lat, ORIGIN.lon);
  const lapLength = ground.route.length;

  const picked = pick(rng, ['open', 'open', 'city'] as const);
  const setting = force.setting ?? picked;
  const buildings: Buildings[] = [];
  if (setting === 'city') {
    const count = Math.max(1, Math.round(lapLength / 500));
    for (let i = 0; i < count; i++) {
      const from = between(rng, 0, lapLength * 0.9);
      buildings.push({
        from,
        to: Math.min(lapLength, from + between(rng, 60, 220)),
        push: between(rng, 4, 13),
        phase: between(rng, 0, 6.28),
      });
    }
  }

  const sport = exam && rng() < 0.2 ? 'ride' : 'run';
  const usualCount = kind === 'laps' ? Math.round(between(rng, 3, 7)) : pick(rng, [2, 2, 3, 4, 6]);
  const attempts = force.attempts ?? usualCount;
  const pace = sport === 'ride' ? between(rng, 6, 9) : between(rng, 2.3, 4.6);
  const hills = [1, 2, 3].map((k) => ({ k, a: between(rng, 0, 0.05), p: between(rng, 0, 6.28) }));
  const maybe = rng() < 0.25;
  const pausing = force.pausing ?? maybe;

  const closed = ground.route.closed;
  const startLine = closed ? between(rng, 0, lapLength) : 40;
  const raceLength = closed ? lapLength : lapLength - 80;
  const normal = normals(rngFor(seed, 'gaps'));
  const spread = closeness === 'equal' ? 0 : closeness === 'close' ? 2.5 : 15;
  const usual = raceLength / pace;
  const targets = Array.from({ length: attempts }, () => Math.max(usual * 0.6, usual + (spread / Math.SQRT2) * normal()));

  const receiver = (r: Rng): Receiver => {
    const noise = normals(r);
    const kindOf = exam && r() < 0.25 ? 'phone in a pocket' : 'watch';
    return {
      kind: kindOf,
      quality: Math.exp(0.35 * noise()) * (kindOf === 'watch' ? 1 : 1.5),
      sampling: pick(r, ['every second', 'every second', 'every few seconds', 'when it likes'] as const),
      wholeSeconds: r() < 0.5,
      trailing: r() < 0.6 ? between(r, 0.5, 2.5) : 0,
      jumps: r() < 0.4 ? 1 / between(r, 200, 700) : 0,
      dropouts: r() < 0.3 ? 1 / between(r, 200, 600) : 0,
      drift: 1,
      flutter: 1,
      ...force,
    };
  };

  const perRecording = kind === 'laps' ? [targets] : targets.map((t) => [t]);
  const device = receiver(rngFor(seed, 'device'));
  const receivers: Receiver[] = [];
  const walks: Walk[] = [];
  const recordings = perRecording.map((times, i): Recording => {
    const r = rngFor(seed, `athlete ${i}`);
    const leadIn = closed ? between(r, 6, 60) : between(r, 6, 30);
    const walk = move(ground, startLine, raceLength, times, leadIn, { pace, hills, pausing, lane: force.lane ?? 0.9, moods: force.moods ?? 0.05 }, r);
    // Usually the same watch each time, but not always.
    const own = r() < 0.75 ? device : receiver(r);
    receivers.push(own);
    walks.push(walk);
    return { id: `${seed}/${i}`, name: `Recording ${i + 1}`, fixes: record(walk, own, buildings, plane, r) };
  });

  const conditions = [
    `shape: ${ground.shape}`,
    `setting: ${setting}`,
    `sport: ${sport}`,
    `pauses: ${pausing ? 'yes' : 'no'}`,
    `sampling: ${receivers.every((r) => r.sampling === 'every second') ? 'every second' : 'sparse'}`,
    `jumps or gaps: ${receivers.some((r) => r.jumps + r.dropouts > 0) ? 'yes' : 'no'}`,
    `receiver: ${receivers.some((r) => r.kind !== 'watch') ? 'phone' : 'watch'}`,
    `attempts: ${attempts === 2 ? 'two' : 'three or more'}`,
  ];

  const at = new Float64Array(4);
  const spot = (s: number) => {
    ground.route.sample(s, at);
    return plane.from(at[0]!, at[1]!);
  };
  return {
    seed,
    kind,
    closeness,
    conditions,
    recordings,
    attempts,
    ground,
    plane,
    startAt: spot(startLine),
    finishAt: spot(startLine + raceLength),
    truth(recording, line, linePlane, about) {
      const walk = walks[recording]!;
      // The engine drew its line on its own plane. Bring it onto this one.
      const a = linePlane.from(line[0]!, line[1]!);
      const p = plane.to(a.lat, a.lon);
      let best: number | null = null;
      let before = NaN;
      for (let i = 0; i < walk.t.length; i++) {
        const rx = walk.x[i]! - p.x;
        const ry = walk.y[i]! - p.y;
        const past = rx * line[2]! + ry * line[3]!;
        const crossed = before < 0 && past >= 0;
        const step = past - before;
        before = past;
        if (crossed && Math.abs(ry * line[2]! - rx * line[3]!) < 40) {
          const t = walk.t[i]! - (DT * past) / step;
          if (Math.abs(t - about) > 40) continue;
          if (best === null || Math.abs(t - about) < Math.abs(best - about)) best = t;
        }
      }
      return best;
    },
  };
}

interface Style {
  pace: number;
  hills: readonly { k: number; a: number; p: number }[];
  pausing: boolean;
  lane: number;
  moods: number;
}

/** Share of an adjustment made by a given point of a pass: 0 before it, 1 after, level through the middle. */
function eased(u: number): number {
  const ramp = 0.15;
  const area = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 0.5 + (v - 1) : v ** 3 - v ** 4 / 2);
  const upTo = Math.min(1, Math.max(0, u));
  const left = ramp * area(Math.min(upTo, 0.5) / ramp);
  const right = upTo <= 0.5 ? 0 : 2 * ramp * area(0.5 / ramp) - ramp * area((1 - upTo) / ramp) - ramp * area(0.5 / ramp);
  return (left + right) / (1 - ramp);
}

/**
 * Moves an athlete along the road. Each pass between the lines is made to
 * take exactly its target time, so equal runs are equal however they got there.
 */
function move(ground: Ground, start: number, race: number, times: readonly number[], leadIn: number, style: Style, rng: Rng): Walk {
  const { route } = ground;
  const normal = normals(rng);
  const from = start - leadIn - UNSEEN;
  const last = start + race * times.length;
  const off = last + (route.closed ? between(rng, 6, 60) : between(rng, 6, 30));
  const to = off + UNSEEN;

  // Pace against distance: hills everyone feels, and a wander of the athlete's own.
  const step = 1;
  const n = Math.ceil((to - from) / step) + 1;
  const clock = new Float64Array(n);
  let own = style.moods * normal();
  const fade = Math.exp(-step / 130);
  const tire = between(rng, -0.04, 0.06);
  for (let i = 1; i < n; i++) {
    const s = from + i * step;
    own = own * fade + style.moods * Math.sqrt(1 - fade * fade) * normal();
    const hill = style.hills.reduce((sum, h) => sum + h.a * Math.sin((h.k * 6.283 * s) / route.length + h.p), 0);
    const speed = style.pace * Math.max(0.4, 1 + own + hill - tire * (i / n));
    clock[i] = clock[i - 1]! + step / speed;
  }
  if (style.pausing) {
    const pauses = 1 + Math.floor(rng() * 2);
    for (let p = 0; p < pauses; p++) {
      const where = Math.floor(between(rng, 0.05, 0.95) * n);
      // A long stop would force a sprint to keep the target time, so stops suit the distance.
      const wait = between(rng, 5, Math.max(8, Math.min(50, (0.1 * race) / style.pace)));
      for (let i = where; i < n; i++) clock[i]! += wait;
    }
  }

  // Bring each pass to its target by running all of it a touch faster or slower.
  // The change eases in and out, since nobody changes speed at once at a line.
  const read = (s: number) => {
    const at = (s - from) / step;
    const lo = Math.min(n - 2, Math.floor(at));
    return clock[lo]! + (clock[lo + 1]! - clock[lo]!) * (at - lo);
  };
  const owed = times.map((target, k) => target - (read(start + (k + 1) * race) - read(start + k * race)));
  for (let i = 0; i < n; i++) {
    const s = from + i * step;
    owed.forEach((seconds, k) => (clock[i]! += seconds * eased((s - start - k * race) / race)));
  }

  const count = Math.floor(clock[n - 1]! / DT);
  const offset = 1000 + rng();
  const walk: Walk = {
    on: offset + read(start - leadIn),
    off: offset + read(off),
    t: new Float64Array(count),
    x: new Float64Array(count),
    y: new Float64Array(count),
    place: new Float64Array(count),
  };
  let lane = normal() * style.lane;
  let i = 0;
  let lastS = from;
  const at = new Float64Array(4);
  for (let k = 0; k < count; k++) {
    const t = k * DT;
    while (i < n - 2 && clock[i + 1]! < t) i++;
    const s = from + step * (i + Math.min(1, Math.max(0, (t - clock[i]!) / (clock[i + 1]! - clock[i]!))));
    const laneFade = Math.exp(-(s - lastS) / 45);
    lane = lane * laneFade + style.lane * Math.sqrt(1 - laneFade ** 2) * normal();
    lastS = s;
    route.sample(s, at);
    walk.t[k] = offset + t;
    walk.x[k] = at[0]! - at[3]! * lane;
    walk.y[k] = at[1]! + at[2]! * lane;
    walk.place[k] = route.wrap(s);
  }
  return walk;
}
