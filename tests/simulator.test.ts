import { expect, test } from 'vitest';
import { simulate } from '../src/sim/world';

/** The true time between the start and finish places, straight from the simulator. */
function trueTimes(seed: string, exam = false) {
  const world = simulate(seed, exam);
  const at = new Float64Array(4);
  const line = (place: { lat: number; lon: number }, s: number) => {
    const p = world.plane.to(place.lat, place.lon);
    world.ground.route.sample(s, at);
    return Float64Array.of(p.x, p.y, at[2]!, at[3]!);
  };
  return { world, line };
}

test('equal runs really are equal, and the clock agrees with the ground', { timeout: 60_000 }, () => {
  let checked = 0;
  for (let i = 0; i < 36; i++) {
    const { world, line } = trueTimes(`truth/${i}`);
    if (world.closeness !== 'equal' || world.kind !== 'laps') continue;
    const place = world.plane.to(world.startAt.lat, world.startAt.lon);
    const route = world.ground.route;
    const at = new Float64Array(4);
    let s = 0;
    let best = Infinity;
    for (let d = 0; d < route.length; d += 0.5) {
      route.sample(d, at);
      const miss = Math.hypot(at[0]! - place.x, at[1]! - place.y);
      if (miss < best) [best, s] = [miss, d];
    }
    const fixes = world.recordings[0]!.fixes;
    const crossings = new Set<number>();
    for (let t = fixes[0]!.t; t < fixes.at(-1)!.t; t += 20) {
      const c = world.truth(0, line(world.startAt, s), world.plane, t);
      if (c !== null) crossings.add(Math.round(c * 1000) / 1000);
    }
    const times = [...crossings].sort((a, b) => a - b);
    expect(times.length).toBe(world.attempts + 1);
    const laps = times.slice(1).map((t, k) => t - times[k]!);
    expect(Math.max(...laps) - Math.min(...laps)).toBeLessThan(0.1);
    checked++;
  }
  expect(checked).toBeGreaterThan(3);
});

test('a seed always makes the same race', () => {
  expect(simulate('same', true).recordings).toEqual(simulate('same', true).recordings);
  expect(simulate('same', true).recordings).not.toEqual(simulate('other', true).recordings);
});
