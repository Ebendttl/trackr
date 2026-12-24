import { describe, expect, test } from 'vitest';
import { clean } from '../src/engine/clean';
import { findLoop } from '../src/engine/laps';
import { match } from '../src/engine/match';
import { Plane } from '../src/engine/plane';
import { atLine, setUpRace } from '../src/engine/race';
import { normals, rngFor } from '../src/engine/random';
import { Route } from '../src/engine/route';
import { simpleElapsed } from '../src/engine/simple';
import { type Fix, RaceError, type Recording, type Track } from '../src/engine/types';
import { gapBetween } from '../src/engine/verdict';

const plane = new Plane(6.6, 3.35);

/** Runs along corners at a steady speed, one fix a second, with a little scatter. */
function run(id: string, corners: [number, number][], speed: number, shift: [number, number] = [0, 0], laps = 1): Recording {
  const g = normals(rngFor(id));
  const path: [number, number][] = [];
  for (let l = 0; l < laps; l++) path.push(...corners);
  if (laps > 1) path.push(corners[0]!);
  const fixes: Fix[] = [];
  let t = 1000;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!;
    const [bx, by] = path[i]!;
    const steps = Math.round(Math.hypot(bx - ax, by - ay) / speed);
    for (let k = 0; k < steps; k++) {
      const x = ax + ((bx - ax) * k) / steps + shift[0] + 0.3 * g();
      const y = ay + ((by - ay) * k) / steps + shift[1] + 0.3 * g();
      fixes.push({ t: t++, ...plane.from(x, y) });
    }
  }
  return { id, name: id, fixes };
}

const street: [number, number][] = [[0, 0], [600, 0], [600, 400], [1100, 400]];
const block: [number, number][] = [[0, 0], [200, 0], [200, 150], [0, 150]];
const fromPoints = (points: [number, number][]) => new Route(points.map(([x, y]) => ({ x, y })), false);
const asTrack = (r: Recording): Track => clean(r, plane);

describe('cleaning', () => {
  test('removes a jump that lasts several fixes and keeps the rest', () => {
    const r = run('jump', street, 3);
    for (let i = 100; i < 106; i++) r.fixes[i] = { ...r.fixes[i]!, lat: r.fixes[i]!.lat + 60 / 111_195 };
    const track = asTrack(r);
    expect(track.t.length).toBe(r.fixes.length - 6);
    expect(Math.max(...track.y)).toBeLessThan(410);
  });

  test('sorts, drops repeats and ignores impossible places', () => {
    const r = run('mess', street, 3);
    const n = r.fixes.length;
    r.fixes.push({ ...r.fixes[5]! }, { t: 1003.5, lat: 0, lon: 0 }, { t: NaN, lat: 6.6, lon: 3.35 }, { t: 1004.5, lat: 120, lon: 3 });
    r.fixes.reverse();
    expect(asTrack(r).t.length).toBe(n);
  });
});

describe('matching', () => {
  test('knows the way out from the way back on the same road', () => {
    const there: [number, number][] = [[0, 0], [500, 0], [500, 2], [0, 2]];
    const m = match(asTrack(run('back', there, 3)), fromPoints(there));
    expect(m.s[30]).toBeGreaterThan(70);
    expect(m.s[30]).toBeLessThan(110);
    expect(m.s.at(-30)).toBeGreaterThan(890);
  });

  test('counts up through laps', () => {
    const track = asTrack(run('laps', block, 3.5, [0, 0], 4));
    const m = match(track, new Route(block.map(([x, y]) => ({ x, y })), true));
    expect(m.s.at(-1)! - m.s[0]!).toBeGreaterThan(2750);
    expect(m.s.at(-1)! - m.s[0]!).toBeLessThan(2850);
  });
});

describe('finding laps', () => {
  test('finds a loop and its length', () => {
    const loop = findLoop(asTrack(run('loop', block, 3.5, [0, 0], 4)));
    expect(loop).not.toBeNull();
    expect(Math.abs(loop!.length - 700)).toBeLessThan(25);
  });

  test('does not call an out-and-back a loop', () => {
    expect(findLoop(asTrack(run('there', [[0, 0], [800, 0], [800, 3], [0, 3]], 3)))).toBeNull();
  });
});

describe('racing', () => {
  test('names the faster of two clearly different runs', () => {
    const race = setUpRace([run('slow', street, 3), run('quick', street, 3.5, [2, 1])]);
    const [slow, quick] = [race.attempts.find((a) => a.name === 'slow')!, race.attempts.find((a) => a.name === 'quick')!];
    const gap = atLine(race, race.length).gap(quick, slow);
    const expected = race.length / 3 - race.length / 3.5;
    expect(gap.winner).toBe('first');
    expect(gap.seconds.low).toBeLessThan(expected);
    expect(gap.seconds.high).toBeGreaterThan(expected);
  });

  test('will not call a one-second difference', () => {
    const race = setUpRace([run('a', street, 3), run('b', street, 3.006, [3, -2])]);
    const gap = atLine(race, race.length).gap(race.attempts[0]!, race.attempts[1]!);
    expect(gap.winner).toBeNull();
    expect(gap.seconds.low).toBeLessThan(0);
    expect(gap.seconds.high).toBeGreaterThan(0);
  });

  test('swapping the two attempts flips the verdict exactly', () => {
    const race = setUpRace([run('slow', street, 3), run('quick', street, 3.3)]);
    const line = atLine(race, race.length);
    const [a, b] = race.attempts as [typeof race.attempts[0], typeof race.attempts[0]];
    expect(line.gap(a, b).seconds.mid).toBeCloseTo(-line.gap(b, a).seconds.mid, 6);
    expect(line.gap(a, b).firstFaster).toBeCloseTo(1 - line.gap(b, a).firstFaster, 6);
  });

  test('gives the same answer every time', () => {
    const once = () => {
      const race = setUpRace([run('a', street, 3), run('b', street, 3.2)]);
      return atLine(race, race.length).gap(race.attempts[0]!, race.attempts[1]!).seconds;
    };
    expect(once()).toEqual(once());
  });

  test('leaves out a recording of somewhere else, and says so', () => {
    const elsewhere = run('elsewhere', [[0, 900], [900, 900], [900, 1500]], 3);
    const race = setUpRace([run('a', street, 3), run('b', street, 3.2), elsewhere]);
    expect(race.attempts).toHaveLength(2);
    expect(race.leftOut).toEqual([{ name: 'elsewhere', why: 'It follows a different route.' }]);
  });

  test('refuses a single attempt in plain words', () => {
    expect(() => setUpRace([run('alone', street, 3)])).toThrow(RaceError);
  });

  test('splits one recording into its laps', () => {
    const race = setUpRace([run('laps', block, 3.5, [0, 0], 5)]);
    expect(race.attempts.map((a) => a.name)).toEqual(['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4', 'Lap 5']);
  });
});

describe('the gap', () => {
  test('error that two attempts share cancels', () => {
    const g = normals(rngFor('shared'));
    const shared = Float64Array.from({ length: 2000 }, () => 5 * g());
    const first = shared.map((v) => 100 + v);
    const second = shared.map((v) => 101 + v + 0.1 * g());
    // Each time alone is uncertain by many seconds. The gap between them isn't.
    const gap = gapBetween(first, second);
    expect(gap.winner).toBe('first');
    expect(gap.seconds.high - gap.seconds.low).toBeLessThan(0.5);
  });
});

test('the simple method always has an answer', () => {
  const recordings = [run('a', street, 3), run('b', street, 3.006)];
  const race = setUpRace(recordings);
  for (const a of race.attempts) {
    const own = recordings.find((r) => r.id === a.session.track.id)!;
    expect(simpleElapsed(race, a, own, race.length)).toBeGreaterThan(100);
  }
});
