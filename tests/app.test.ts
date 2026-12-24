import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { COLOURS } from '../src/app/colours';
import { DEMOS, type DemoName, demoRecordings } from '../src/app/demo/races';
import { type Comparison, compare, type RaceView, viewOf } from '../src/app/view';
import { shortWords, wordsFor } from '../src/app/words';
import { type Race, setUpRace } from '../src/engine/race';
import { inTwenty } from '../src/engine/verdict';
import { truthsAt } from '../src/sim/judge';
import { simulate } from '../src/sim/world';

const names = Object.keys(DEMOS) as DemoName[];

describe.each(names)('demo race "%s"', (name) => {
  let race: Race;
  let view: RaceView;
  /** Every pair at twenty lines along the route. */
  let all: { c: Comparison; truth: number }[];

  beforeAll(() => {
    const demo = DEMOS[name];
    const { recordings, options } = demoRecordings(demo);
    race = setUpRace(recordings, options);
    view = viewOf(race, true);
    const world = simulate(demo.seed, false, 'force' in demo ? demo.force : {});
    all = Array.from({ length: 20 }, (_, i) => (view.length * (i + 1)) / 20).flatMap((distance) => {
      const truths = truthsAt(world, race, distance);
      return view.runs.flatMap((first, i) =>
        view.runs.slice(i + 1).map((second, k) => ({
          c: compare(view, first, second, distance),
          truth: truths[i + 1 + k]! - truths[i]!,
        })),
      );
    });
  });

  it('is marked as simulated', () => {
    expect(view.simulated).toBe(true);
  });

  it('never names the wrong run at any line, for any pair', () => {
    const wrong = all.filter(({ c, truth }) => c.verdict.winner && (c.verdict.winner === 'first') !== truth > 0);
    expect(wrong.map(({ c, truth }) => `${wordsFor(c).headline} at ${c.distance.toFixed(0)} m, truly ${truth.toFixed(2)}`)).toEqual([]);
  });

  it('holds the true gap inside most of its ranges', () => {
    const held = all.filter(({ c, truth }) => c.verdict.seconds.low <= truth && truth <= c.verdict.seconds.high).length;
    expect(held / all.length).toBeGreaterThan(0.8);
  });

  it('says in words exactly what the engine found', () => {
    for (const { c } of all) {
      const words = wordsFor(c);
      const { winner } = c.verdict;
      if (winner) {
        expect(words.headline.startsWith(`${c[winner].name} `)).toBe(true);
        expect(words.odds).toContain('all 20');
      } else {
        expect(words.headline).toBe('Too close to call');
        expect(shortWords(c)).toBe('too close');
        const { likelier, wins } = inTwenty(c.verdict);
        expect(words.odds).toMatch(new RegExp(`, ${c[likelier].name} (wins|is ahead in) ${wins}\\.`));
        expect(wins).toBeLessThan(20);
        // The gap asked for is always more than the gap there was, even once rounded.
        const [asked, was] = [...words.needed!.matchAll(/[\d.]+\d|\d/g)].map(Number);
        expect(asked!).toBeGreaterThan(was!);
      }
      expect(words.headline.includes('beat')).toBe(winner !== null && c.finish);
    }
  });

  it('explains the colours wherever they could seem to argue with the verdict', () => {
    for (const { c } of all) {
      const { colours } = wordsFor(c);
      // A named winner is never drawn mostly mixed, and any mix a person could see is explained.
      if (c.verdict.winner) {
        expect(c.mix).toBeLessThan(0.3);
        if (c.mix > 0.02) expect(colours).toBeTruthy();
      } else if (c.mix < 0.25) expect(colours).toBeTruthy();
    }
  });
});

describe('colours', () => {
  type Rgb = [number, number, number];
  const parse = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  // Machado, Oliveira and Fernandes (2009), complete loss of each kind of cone.
  const SIGHT: Record<string, number[]> = {
    'full colour': [1, 0, 0, 0, 1, 0, 0, 0, 1],
    'no red cones': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    'no green cones': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    'no blue cones': [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
    'no colour at all': [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
  };
  const lab = (rgb: Rgb) => {
    const [r, g, b] = rgb as Rgb;
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const seen = (rgb: Rgb, m: number[]) => {
    const c = rgb.map(linear);
    return lab([0, 1, 2].map((i) => Math.min(1, Math.max(0, m[i * 3]! * c[0]! + m[i * 3 + 1]! * c[1]! + m[i * 3 + 2]! * c[2]!))) as Rgb);
  };
  const first = parse(COLOURS.first);
  const second = parse(COLOURS.second);
  const all: Record<string, Rgb> = { first, second, mixed: first.map((v, i) => v * second[i]!) as Rgb, page: [1, 1, 1], words: parse(COLOURS.dark) };

  it.each(Object.keys(SIGHT))('stay apart with %s', (sight) => {
    const keys = Object.keys(all);
    const near = keys.flatMap((a, i) =>
      keys.slice(i + 1).map((b) => {
        const [p, q] = [seen(all[a]!, SIGHT[sight]!), seen(all[b]!, SIGHT[sight]!)];
        return { pair: `${a} and ${b}`, apart: Math.round(Math.hypot(...p.map((v, k) => v - q[k]!))) };
      }),
    );
    // 10 is plainly different side by side. These sit side by side.
    expect(near.filter((n) => n.apart < 12)).toEqual([]);
    if (process.env.SHOW) console.log(sight, near.sort((a, b) => a.apart - b.apart).slice(0, 4));
  });
});

it('keeps clear of the other project’s language', () => {
  const files = readdirSync('src/app', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|css)$/.test(f));
  const words = files.filter((f) => /\b(paper|print(ed|s|ing)?|ink|answer sheet|bubble)\b/i.test(readFileSync(`src/app/${f}`, 'utf8')));
  expect(words).toEqual([]);
});
