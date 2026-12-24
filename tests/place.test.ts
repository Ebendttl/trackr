import { describe, expect, test } from 'vitest';
import { lapOrigins, linesAt } from '../src/engine/place';
import { Plane } from '../src/engine/plane';
import { atLine, setUpRace } from '../src/engine/race';
import { normals, rngFor } from '../src/engine/random';
import { Route } from '../src/engine/route';
import type { Recording } from '../src/engine/types';

const plane = new Plane(6.6, 3.35);
const LONG = 1200;
const startAt = plane.from(40, 0);
const finishAt = plane.from(LONG - 40, 0);

/** Runs along a straight road, stopping `short` metres from its end. */
function run(id: string, speed: number, short = 0): Recording {
  const g = normals(rngFor(id));
  const count = Math.floor((LONG - short) / speed);
  const fixes = Array.from({ length: count }, (_, k) => ({ t: 1000 + k, ...plane.from(k * speed + 0.3 * g(), 0.3 * g()) }));
  return { id, name: id, fixes };
}

describe('when a recording stops early', () => {
  test('everyone races to the last point they all reached, and the race says so', () => {
    const race = setUpRace([run('full', 3), run('early', 3.4, 120)], { startAt, finishAt });
    expect(race.attempts).toHaveLength(2);
    expect(race.moved.start).toBe(0);
    expect(race.moved.finish).toBeGreaterThan(75);
    expect(race.moved.finish).toBeLessThan(110);
    expect(atLine(race, race.length).gap(race.attempts[0]!, race.attempts[1]!).winner).toBe('second');
  });

  test('one that stops far too early is left out instead', () => {
    const race = setUpRace([run('a', 3), run('b', 3.2), run('early', 3.1, 300)], { startAt, finishAt });
    expect(race.attempts.map((a) => a.id)).toEqual(['a', 'b']);
    expect(race.leftOut).toEqual([{ name: 'early', why: "It doesn't cover the whole race." }]);
    expect(race.moved).toEqual({ start: 0, finish: 0 });
  });

  test('lines stay where they were asked for when everyone reached them', () => {
    expect(setUpRace([run('a', 3), run('b', 3.2)], { startAt, finishAt }).moved).toEqual({ start: 0, finish: 0 });
  });
});

test('an out-and-back that stops short of home still has a finish', () => {
  // Home is at 0. The route ends 90 m before it on the way back.
  const route = new Route([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 4 }, { x: 90, y: 4 }], false);
  const home = plane.from(0, 2);
  const { start, finish } = linesAt(route, plane, home, home);
  expect(start).toBeLessThan(5);
  expect(finish).toBeCloseTo(route.length, 0);
});

test('only full laps count', () => {
  expect(lapOrigins({ from: -10, to: 1210 }, 0, 400)).toEqual([0, 400, 800]);
  expect(lapOrigins({ from: 20, to: 1210 }, 0, 400)).toEqual([400, 800]);
});
