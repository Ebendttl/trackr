import { describe, expect, test } from 'vitest';
import { setUpRace } from '../src/engine/race';
import { rngFor } from '../src/engine/random';
import { sortIntoRoutes } from '../src/engine/sort';
import type { Recording } from '../src/engine/types';
import { gapBetween } from '../src/engine/verdict';
import { simulate } from '../src/sim/world';

const move = (r: Recording, name: string, lat: number): Recording => ({ ...r, id: name, name, fixes: r.fixes.map((f) => ({ ...f, lat: f.lat + lat })) });

describe('sorting files into routes', () => {
  test('keeps each route together, wherever the files come from', () => {
    const worlds = ['sort/a', 'sort/b', 'sort/c'].map((seed) => simulate(seed, false, { race: 'separate', attempts: 4 }));
    // The first two are streets apart and the third is in another country.
    const piles = worlds.map((w, k) => w.recordings.map((r, i) => move(r, `${k}-${i}`, [0, 0.05, 40][k]!)));
    const mixed = piles.flat().sort((a, b) => a.id.slice(2).localeCompare(b.id.slice(2)));
    const { groups, unusable } = sortIntoRoutes(mixed);
    expect(unusable).toEqual([]);
    expect(groups.map((g) => g.ids.toSorted()).toSorted()).toEqual(piles.map((p) => p.map((r) => r.id)));
    for (const g of groups) expect(setUpRace(mixed.filter((r) => g.ids.includes(r.id)), { draws: 50 }).attempts.length).toBe(4);
  });

  test('knows that one recording of laps can race itself', () => {
    const { recordings } = simulate('sort/laps', false, { race: 'laps', attempts: 5 });
    const { groups } = sortIntoRoutes(recordings);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.laps).toBe(true);
  });

  test('says why a recording is no use', () => {
    const still = { id: 's', name: 's', fixes: Array.from({ length: 60 }, (_, i) => ({ t: i, lat: 6 + i * 1e-7, lon: 3 })) };
    expect(sortIntoRoutes([still])).toMatchObject({ groups: [], unusable: [{ id: 's', why: expect.stringContaining('150 m') }] });
  });
});

describe('the gap a winner would have needed', () => {
  test.each([0.3, 0.7, 1.1, 2.5])('is exactly where the verdict changes, with a spread of %d s', (spread) => {
    const r = rngFor(`needed ${spread}`);
    // Lopsided doubt, as a jump near one line gives.
    const a = Float64Array.from({ length: 1000 }, () => (r() + r() + r() - 1.5) * spread * 2 - (r() < 0.03 ? spread * 3 * r() : 0));
    const slid = (to: number) => {
      const zero = Float64Array.from(a, () => 0);
      const { seconds } = gapBetween(zero, a);
      return gapBetween(zero, a.map((v) => v - seconds.mid + to));
    };
    const { needed } = slid(0);
    expect(slid(needed + 0.01).winner).toBe('first');
    expect(slid(-needed - 0.01).winner).toBe('second');
    expect([slid(needed - 0.02).winner, slid(-needed + 0.02).winner]).toContain(null);
  });
});
