import type { Fix, Recording } from '../engine/types';
import { isFit, readFit } from './fit';
import { attribute, tags } from './xml';

/** Why a file can't be used, in words its owner can act on. */
export class FileError extends Error {
  override name = 'FileError';
}

export const LARGEST_FILE = 40 * 1024 * 1024;
const MOST_FIXES = 200_000;
const FEWEST_FIXES = 30;

/** What the simulator writes as a GPX file's creator, so a made-up run is never taken for a real one. */
export const SIMULATOR = 'Trackr simulator';

/** Reads the track from a GPX, TCX or FIT file, going by what is inside it and not by its name. */
export function readFile(name: string, bytes: Uint8Array): Recording {
  if (bytes.length > LARGEST_FILE) throw new FileError(`${name} is too large. The limit is 40 MB.`);
  if (isFit(bytes)) return check(name, readFit(bytes));
  return readXmlFile(name, new TextDecoder().decode(bytes));
}

export function readXmlFile(name: string, text: string): Recording {
  const start = text.slice(0, 4000).toLowerCase();
  const kind = /<([a-z0-9]+:)?gpx[\s>]/.test(start) ? 'gpx' : /<([a-z0-9]+:)?trainingcenterdatabase[\s>]/.test(start) ? 'tcx' : null;
  if (!kind) throw new FileError(`${name} isn't a GPX, TCX or FIT file.`);
  const recording = check(name, kind === 'gpx' ? gpx(text) : tcx(text));
  return start.includes(`creator="${SIMULATOR.toLowerCase()}"`) ? { ...recording, simulated: true } : recording;
}

function check(name: string, { fixes, points }: Found): Recording {
  if (points > MOST_FIXES) throw new FileError(`${name} has too many positions to read.`);
  if (points === 0) throw new FileError(`${name} has no recorded track in it.`);
  if (fixes.length < points / 2) {
    throw new FileError(`${name} has a route but no times, so there is nothing to race. Export the activity, not the route.`);
  }
  if (fixes.length < FEWEST_FIXES) throw new FileError(`${name} has only ${fixes.length} positions. That's too few to race.`);
  return { id: name, name: name.replace(/\.[a-z]+$/i, ''), fixes };
}

interface Found {
  fixes: Fix[];
  /** Track points seen, whether or not they could be used. */
  points: number;
}

function gpx(text: string): Found {
  const found: Found = { fixes: [], points: 0 };
  let lat = NaN;
  let lon = NaN;
  let time = NaN;
  let inside = false;
  for (const tag of tags(text)) {
    if (tag.name === 'trkpt') {
      if (tag.kind === 'close') {
        keep(found, time, lat, lon);
        inside = false;
        continue;
      }
      found.points++;
      lat = number(attribute(tag, 'lat'));
      lon = number(attribute(tag, 'lon'));
      time = NaN;
      inside = tag.kind === 'open';
    } else if (inside && tag.kind === 'open' && tag.name === 'time') time = Date.parse(tag.text) / 1000;
  }
  return found;
}

function tcx(text: string): Found {
  const found: Found = { fixes: [], points: 0 };
  let [lat, lon, time] = [NaN, NaN, NaN];
  let inside = false;
  for (const tag of tags(text)) {
    if (tag.name === 'trackpoint') {
      if (tag.kind === 'open') {
        [lat, lon, time] = [NaN, NaN, NaN];
        inside = true;
      } else if (tag.kind === 'close') {
        // Indoor and paused points have a time but no place, and aren't counted.
        if (!Number.isNaN(lat)) {
          found.points++;
          keep(found, time, lat, lon);
        }
        inside = false;
      }
    } else if (inside && tag.kind === 'open') {
      if (tag.name === 'time') time = Date.parse(tag.text) / 1000;
      else if (tag.name === 'latitudedegrees') lat = number(tag.text);
      else if (tag.name === 'longitudedegrees') lon = number(tag.text);
    }
  }
  return found;
}

function keep(found: Found, t: number, lat: number, lon: number): void {
  if (!Number.isFinite(t) || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return;
  if (found.fixes.length >= MOST_FIXES) throw new FileError('This file has too many positions to read.');
  found.fixes.push({ t, lat, lon });
}

const number = (text: string | null) => (text === null || text.trim() === '' ? NaN : Number(text));
