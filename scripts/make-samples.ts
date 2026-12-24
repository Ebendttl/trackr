/**
 * Writes the test guide's files:  npm run samples
 * They are simulated runs, marked as such inside, and placed in the open Atlantic.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEMOS, demoRecordings } from '../src/app/demo/races';
import type { Recording } from '../src/engine/types';
import { SIMULATOR } from '../src/import/read';

const OCEAN = { lat: 1.5, lon: -28 };

function gpx({ fixes }: Recording, name: string, began: string): string {
  const [from, lat0, lon0] = [fixes[0]!.t, fixes[0]!.lat, fixes[0]!.lon];
  const points = fixes.map(({ t, lat, lon }) => {
    const time = new Date(Date.parse(began) + (t - from) * 1000).toISOString();
    return `<trkpt lat="${(OCEAN.lat + lat - lat0).toFixed(7)}" lon="${(OCEAN.lon + lon - lon0).toFixed(7)}"><time>${time}</time></trkpt>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="${SIMULATOR}" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>${name} (simulated, not a real run)</name><trkseg>
${points.join('\n')}
</trkseg></trk>
</gpx>
`;
}

mkdirSync('public/samples', { recursive: true });
const park = demoRecordings(DEMOS.three).recordings;
// All three start from one corner of the same made-up park, so they must share one origin.
const origin = park[0]!.fixes[0]!;
const shared = park.map((r) => ({ ...r, fixes: [{ ...origin, t: r.fixes[0]!.t - 1 }, ...r.fixes] }));
const days = ['2026-12-01T06:30:00Z', '2026-12-03T06:34:00Z', '2026-12-06T07:10:00Z'];
shared.forEach((r, i) => {
  const text = gpx(r, ['Tuesday', 'Thursday', 'Sunday'][i]!, days[i]!);
  // The point that lined them up isn't part of the run.
  writeFileSync(`public/samples/park-${[1, 3, 6][i]}-dec.gpx`, text.replace(/<trkpt.*\n/, ''));
});
writeFileSync('public/samples/ten-laps.gpx', gpx(demoRecordings(DEMOS.ten).recordings[0]!, 'Ten laps', '2026-12-08T17:05:00Z'));
writeFileSync('public/samples/broken.gpx', `<?xml version="1.0"?>\n<gpx version="1.1" creator="${SIMULATOR}"><trk><name>Broken on purpose</name><trkseg>\n<trkpt lat="1.5" lon="-28.0"></trkpt>\n<trkpt lat="1.5001" lon="-28.0"></trkpt>\n`);
