import { describe, expect, test } from 'vitest';
import { addDoubt, chanceAt, jumpsIn } from '../src/engine/doubt';
import { gapBetween, inTwenty } from '../src/engine/verdict';

const jump = (from: number) => ({ kind: 'jump', from, to: from }) as const;

describe('doubt near a jump', () => {
  test('fixes thrown out together are one jump, and more of them is worse', () => {
    const [small, large] = jumpsIn([jump(100), ...[300, 303, 306, 309, 312, 315].map(jump)]);
    expect(large).toMatchObject({ from: 300, to: 315 });
    expect(large!.chance).toBeGreaterThan(small!.chance * 3);
  });

  test('a silence beside a jump makes it worse', () => {
    const [alone] = jumpsIn([jump(100)]);
    const [hidden] = jumpsIn([jump(100), { kind: 'silence', from: 102, to: 130 }]);
    expect(hidden!.chance).toBeGreaterThan(alone!.chance * 1.5);
    expect(jumpsIn([{ kind: 'silence', from: 0, to: 60 }])).toEqual([]);
  });

  test('widens lines near the jump, leaves the rest alone, and never leaps between neighbours', () => {
    const draws = 1000;
    const columns = 81;
    // A steady 3 m/s with a line every 5 m, so column 40 is crossed at 66.7 s.
    const times = Float32Array.from({ length: draws * columns }, (_, i) => (Math.floor(i / draws) * 5) / 3);
    addDoubt(times, draws, 5, 0, 3, jumpsIn(Array.from({ length: 9 }, (_, k) => jump(64 + k))), 'test');
    const spread = (c: number) => Math.sqrt(times.subarray(c * draws, (c + 1) * draws).reduce((s, v) => s + (v - (c * 5) / 3) ** 2, 0) / draws);
    expect(spread(0)).toBeCloseTo(0.08, 1);
    expect(spread(80)).toBeLessThan(0.1);
    expect(spread(41)).toBeGreaterThan(1);
    for (let c = 1; c < columns; c++) expect(Math.abs(spread(c) - spread(c - 1))).toBeLessThan(0.8);
  });

  test('fades with time', () => {
    const [j] = jumpsIn([jump(100)]);
    expect(chanceAt(j!, 100)).toBe(j!.chance);
    expect(chanceAt(j!, 130)).toBeLessThan(j!.chance / 1000);
  });
});

describe('the words for the odds', () => {
  const draws = (losing: number, gap: number) => {
    const first = new Float64Array(1000);
    return [first, Float64Array.from(first, (_, i) => (i < losing ? -0.1 : gap))] as const;
  };

  test('small gaps need more certainty than large ones', () => {
    expect(gapBetween(...draws(8, 1.5)).winner).toBeNull();
    expect(gapBetween(...draws(8, 5)).winner).toBe('first');
    expect(gapBetween(...draws(8, 5), true).winner).toBeNull();
    expect(gapBetween(...draws(3, 1.5)).winner).toBe('first');
  });

  test('never says 20 of 20 about a race that is too close to call', () => {
    expect(inTwenty(gapBetween(...draws(8, 1.5)))).toEqual({ likelier: 'first', wins: 19 });
    expect(inTwenty(gapBetween(...draws(215, 1.5)))).toEqual({ likelier: 'first', wins: 16 });
    expect(inTwenty(gapBetween(...draws(700, 1.5)))).toEqual({ likelier: 'second', wins: 14 });
    expect(inTwenty(gapBetween(...draws(0, 5)))).toEqual({ likelier: 'first', wins: 20 });
  });
});
