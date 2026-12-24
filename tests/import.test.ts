import { expect, test } from 'vitest';
import { FileError, readFile, readXmlFile } from '../src/import/read';

const time = (i: number) => new Date(Date.UTC(2026, 0, 1, 6, 0, i)).toISOString();
const gpx = (points: string) => `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${points}</trkseg></trk></gpx>`;
const good = Array.from({ length: 40 }, (_, i) => `<trkpt lat="6.6${i}" lon="3.35"><ele>4</ele><time>${time(i)}</time></trkpt>`).join('');

test('reads GPX, with either quote and with namespaces', () => {
  expect(readXmlFile('run.gpx', gpx(good)).fixes).toHaveLength(40);
  const odd = gpx(good).replaceAll('"', "'").replaceAll('trkpt', 'g:trkpt');
  expect(readXmlFile('run.gpx', odd).fixes[1]).toEqual({ t: Date.UTC(2026, 0, 1, 6, 0, 1) / 1000, lat: 6.61, lon: 3.35 });
});

test('reads TCX and skips points without a place', () => {
  const point = (i: number, place: boolean) =>
    `<Trackpoint><Time>${time(i)}</Time>${place ? `<Position><LatitudeDegrees>6.6</LatitudeDegrees><LongitudeDegrees>3.35</LongitudeDegrees></Position>` : ''}</Trackpoint>`;
  const body = Array.from({ length: 60 }, (_, i) => point(i, i % 3 > 0)).join('');
  const text = `<TrainingCenterDatabase><Activities><Activity><Lap><Track>${body}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
  expect(readXmlFile('run.tcx', text).fixes).toHaveLength(40);
});

test('says what is wrong with files it cannot use', () => {
  expect(() => readXmlFile('photo.gpx', 'not xml at all')).toThrow(/isn't a GPX, TCX or FIT/);
  expect(() => readXmlFile('empty.gpx', gpx(''))).toThrow(/no recorded track/);
  expect(() => readXmlFile('route.gpx', gpx('<trkpt lat="6" lon="3"/>'.repeat(50)))).toThrow(/no times/);
  expect(() => readXmlFile('short.gpx', gpx(good.slice(0, good.indexOf('</trkpt>') + 8)))).toThrow(FileError);
});

test('ignores entities, document types, comments and cut-off files', () => {
  const nasty = `<!DOCTYPE gpx [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>${gpx(`<!-- <trkpt lat="1" lon="1"> -->${good}`)}`;
  expect(readXmlFile('run.gpx', nasty).fixes).toHaveLength(40);
  expect(readXmlFile('run.gpx', gpx(good).slice(0, -80)).fixes.length).toBeGreaterThanOrEqual(38);
});

/** Builds a FIT file the way a watch would, with an app's extra field and one point without a place. */
function fit({ bigEndian = false, compressed = false } = {}): Uint8Array {
  const body: number[] = [];
  const put = (value: number, size: number) => {
    const bytes = Array.from({ length: size }, (_, i) => Math.floor((value < 0 ? value + 2 ** 32 : value) / 256 ** i) % 256);
    body.push(...(bigEndian ? bytes.reverse() : bytes));
  };
  body.push(0x60, 0, bigEndian ? 1 : 0);
  put(20, 2);
  body.push(4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 3, 1, 0x02, 1, 7, 2, 0);
  if (compressed) {
    body.push(0x41, 0, bigEndian ? 1 : 0);
    put(20, 2);
    body.push(2, 0, 4, 0x85, 1, 4, 0x85);
  }
  const start = 1_000_000_000;
  for (let i = 0; i < 40; i++) {
    const lat = i === 7 ? 0x7fffffff : Math.round(((6.6 + i * 1e-4) * 2 ** 31) / 180);
    const lon = Math.round((-3.35 * 2 ** 31) / 180);
    if (compressed && i > 0) body.push(0x80 | (1 << 5) | ((start + i) & 0x1f));
    else {
      body.push(0);
      put(start + i, 4);
    }
    put(lat, 4);
    put(lon, 4);
    if (!compressed || i === 0) body.push(150, 9, 9);
  }
  const size = body.length;
  return Uint8Array.from([14, 32, 0, 0, size & 255, size >> 8, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0, ...body, 0, 0]);
}

test.each([{}, { bigEndian: true }, { compressed: true }])('reads FIT, whichever way round it was written: %o', (how) => {
  const { fixes } = readFile('run.fit', fit(how));
  expect(fixes).toHaveLength(39);
  expect(fixes[8]!.t - fixes[0]!.t).toBe(9);
  expect(fixes[0]!.t).toBe(1_631_065_600);
  expect(fixes[3]!.lat).toBeCloseTo(6.6003, 6);
  expect(fixes[3]!.lon).toBeCloseTo(-3.35, 6);
});

test('survives FIT files that are cut off or scrambled', () => {
  const good = fit();
  for (let cut = 0; cut < good.length; cut += 3) {
    try {
      readFile('cut.fit', good.slice(0, cut));
    } catch (error) {
      expect(error).toBeInstanceOf(FileError);
    }
  }
  for (let seed = 1; seed < 400; seed++) {
    const bad = good.slice();
    for (let k = 0; k < 6; k++) bad[14 + ((seed * 7919 + k * 104729) % (bad.length - 14))] = (seed * 31 + k * 17) & 255;
    try {
      readFile('bad.fit', bad);
    } catch (error) {
      expect(error).toBeInstanceOf(FileError);
    }
  }
});
