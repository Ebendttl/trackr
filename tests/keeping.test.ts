import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { looksLikeBackup, readBackup, writeBackup } from '../src/app/backup';
import { namesFor } from '../src/app/names';
import { findOldWorkouts } from '../src/app/old';
import { unpack } from '../src/app/pack';
import { roadToShow } from '../src/app/share';
import type { Saved } from '../src/app/store';
import type { RaceView } from '../src/app/view';
import { unzip } from '../src/import/unzip';

const saved: Saved = { id: 'a', file: 'a.gpx', began: 1_790_000_000, added: 1, name: 'Rainy one', simulated: true, t: Float64Array.of(1, 2), lat: Float64Array.of(1.5, 1.6), lon: Float64Array.of(-28, -28.1) };

describe('a backup', () => {
  it('comes back as it went', () => {
    const text = writeBackup([saved], []);
    expect(looksLikeBackup(text)).toBe(true);
    expect(readBackup(text)).toEqual({ recordings: [saved], old: [] });
  });

  it.each([
    ['cut short', (t: string) => t.slice(0, -20)],
    ['a latitude off the globe', (t: string) => t.replace('1.6', '91')],
    ['fewer times than places', (t: string) => t.replace('"t":[1,2]', '"t":[1]')],
    ['words where numbers belong', (t: string) => t.replace('"t":[1,2]', '"t":["1",2]')],
    ['no recordings list', (t: string) => t.replace('"recordings"', '"others"')],
  ])('is refused with %s', (_, spoil) => {
    const text = writeBackup([saved], []);
    expect(spoil(text)).not.toBe(text);
    expect(readBackup(spoil(text))).toBeNull();
  });
});

describe('old workouts', () => {
  const holding = (all: Record<string, string>) => ({ getItem: (k: string) => all[k] ?? null });
  it('are found under both old names, once each', () => {
    const w = { id: 7, type: 'running', date: '2025-05-02T07:00:00.000Z', distance: 5, duration: 27 };
    const found = findOldWorkouts(holding({ workouts: JSON.stringify([w]), 'trackr-apex-workouts': JSON.stringify([w, { ...w, id: 8 }]) }));
    expect(found.map((f) => [f.id, f.kilometres, f.minutes])).toEqual([['7', 5, 27], ['8', 5, 27]]);
  });
  it('that are damaged or not ours are left alone', () => {
    expect(findOldWorkouts(holding({ workouts: '{oops', 'trackr-apex-workouts': JSON.stringify([null, 3, { id: 1 }]) }))).toEqual([]);
  });
});

describe('names', () => {
  const at = (iso: string, id: string, name: string | null = null) => ({ id, name, began: new Date(iso).getTime() / 1000 });
  it('are the day, with more only when two would be the same', () => {
    expect([...namesFor([at('2026-12-01T07:00', 'a'), at('2026-12-03T07:00', 'b')]).values()]).toEqual(['1 Dec', '3 Dec']);
    expect([...namesFor([at('2026-12-01T07:00', 'a'), at('2026-12-01T18:30', 'b')]).values()]).toEqual(['1 Dec 07:00', '1 Dec 18:30']);
    expect([...namesFor([at('2025-12-01T07:00', 'a'), at('2026-12-01T07:00', 'b')]).values()]).toEqual(['1 Dec 2025', '1 Dec 2026']);
    expect(new Set(namesFor([at('2026-12-01T07:00', 'a', 'Same'), at('2026-12-01T07:00', 'b', 'Same')]).values()).size).toBe(2);
  });
});

describe('compressed files', () => {
  it('open, and plain ones pass through', async () => {
    const plain = new TextEncoder().encode('<gpx>');
    expect(await unzip('a.gpx', plain)).toEqual(plain);
    expect(await unzip('a.gpx.gz', new Uint8Array(gzipSync(plain)))).toEqual(plain);
  });
  it('that would swell past the limit are stopped', async () => {
    const small = new Uint8Array(gzipSync(Buffer.alloc(60 * 1024 * 1024), { level: 9 }));
    expect(small.length).toBeLessThan(100_000);
    await expect(unzip('bomb.gz', small)).rejects.toThrow('too large once opened');
  });
});

describe('a shared route', () => {
  const real = unpack(new Uint8Array(gunzipSync(readFileSync('public/demo/three.race'))));
  /** A straight road 3 km long, with the ends of each recording a little off it. */
  const road = (ends: number[]): RaceView => ({ ...real, lines: 301, road: Float32Array.from({ length: 1204 }, (_, i) => (i % 4 === 0 ? (i / 4) * 10 : 0)), ends });

  it('never shows road within 150 m of where anyone began or ended, wherever that was', () => {
    for (let x = 0; x <= 3000; x += 70) {
      for (const y of [-60, 0, 45]) {
        const shown = roadToShow(road([x, y, 3000 - x / 2, -y]), true).flat();
        const hidden = [[0, 0], [3000, 0], [x, y], [3000 - x / 2, -y]] as const;
        for (const p of shown) for (const h of hidden) expect(Math.hypot(p[0] - h[0], p[1] - h[1])).toBeGreaterThanOrEqual(150);
      }
    }
  });

  it('does not hide an even stretch on each side, which would point at the door', () => {
    const uneven = Array.from({ length: 20 }, (_, i) => {
      const x = 1200 + i * 30;
      const xs = roadToShow(road([x, 0, x, 0]), true).map((piece) => piece.map((p) => p[0]));
      const before = xs.flat().filter((v) => v < x);
      const after = xs.flat().filter((v) => v > x);
      return Math.abs(x - Math.max(...before) - (Math.min(...after) - x));
    });
    expect(uneven.filter((d) => d > 20).length).toBeGreaterThan(14);
  });

  it('shows the same road every time', () => {
    expect(roadToShow(real, true)).toEqual(roadToShow(real, true));
  });
});
