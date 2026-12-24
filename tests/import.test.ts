import { expect, test } from 'vitest';
import { FileError, readXmlFile } from '../src/import/read';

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
  expect(() => readXmlFile('photo.gpx', 'not xml at all')).toThrow(/isn't a GPX or TCX/);
  expect(() => readXmlFile('empty.gpx', gpx(''))).toThrow(/no recorded track/);
  expect(() => readXmlFile('route.gpx', gpx('<trkpt lat="6" lon="3"/>'.repeat(50)))).toThrow(/no times/);
  expect(() => readXmlFile('short.gpx', gpx(good.slice(0, good.indexOf('</trkpt>') + 8)))).toThrow(FileError);
});

test('ignores entities, document types, comments and cut-off files', () => {
  const nasty = `<!DOCTYPE gpx [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>${gpx(`<!-- <trkpt lat="1" lon="1"> -->${good}`)}`;
  expect(readXmlFile('run.gpx', nasty).fixes).toHaveLength(40);
  expect(readXmlFile('run.gpx', gpx(good).slice(0, -80)).fixes.length).toBeGreaterThanOrEqual(38);
});
