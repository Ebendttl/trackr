import type { Fix } from '../engine/types';

/**
 * Reads positions from a FIT file, the format most sports watches save.
 *
 * A FIT file is a list of messages. A definition says which fields a message
 * holds and how long each one is, and the data messages after it follow that
 * layout. Only "record" messages matter here: a time and a place. Everything
 * else is stepped over by its stated length. Lengths come from a stranger's
 * file, so each is checked against what is left before it is used.
 */

/** Seconds from 1970 to 31 December 1989, where FIT starts counting. */
const EPOCH = 631_065_600;
const RECORD = 20;
const TIMESTAMP = 253;
const LATITUDE = 0;
const LONGITUDE = 1;
const NO_PLACE = 0x7fffffff;
const NO_TIME = 0xffffffff;
/** A whole turn is 2^32 of FIT's units. */
const DEGREES = 180 / 2 ** 31;

interface Layout {
  message: number;
  littleEndian: boolean;
  length: number;
  /** Where each field we want begins, or -1. */
  time: number;
  lat: number;
  lon: number;
}

export function isFit(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(8, 12)) === '.FIT';
}

export function readFit(bytes: Uint8Array): { fixes: Fix[]; points: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fixes: Fix[] = [];
  let points = 0;
  let at = 0;
  // Several FIT files may be joined end to end.
  while (at + 12 <= bytes.length && isFit(bytes.subarray(at))) {
    const header = view.getUint8(at);
    if (header < 12) break;
    const body = at + header;
    const end = Math.min(bytes.length, body + view.getUint32(at + 4, true));
    points += readMessages(view, body, end, fixes);
    at = end + 2;
  }
  return { fixes, points };
}

function readMessages(view: DataView, from: number, end: number, fixes: Fix[]): number {
  const layouts = new Map<number, Layout>();
  let points = 0;
  let clock = NaN;
  let at = from;
  while (at < end) {
    const head = view.getUint8(at++);
    const compressed = (head & 0x80) !== 0;
    if (!compressed && head & 0x40) {
      const layout = readLayout(view, at, end, (head & 0x20) !== 0);
      if (!layout) return points;
      layouts.set(head & 0x0f, layout.layout);
      at = layout.next;
      continue;
    }
    const layout = layouts.get(compressed ? (head >> 5) & 0x03 : head & 0x0f);
    // Without a layout the length is unknown, so nothing after this can be trusted.
    if (!layout || at + layout.length > end) return points;
    if (compressed && !Number.isNaN(clock)) {
      // Only the last five bits of the time are stored. It only ever moves forward.
      clock += ((head & 0x1f) - (clock & 0x1f) + 32) % 32;
    }
    if (layout.time >= 0) {
      const time = view.getUint32(at + layout.time, layout.littleEndian);
      if (time !== NO_TIME) clock = time;
    }
    if (layout.message === RECORD && layout.lat >= 0 && layout.lon >= 0) {
      const lat = view.getInt32(at + layout.lat, layout.littleEndian);
      const lon = view.getInt32(at + layout.lon, layout.littleEndian);
      if (lat !== NO_PLACE && lon !== NO_PLACE) {
        points++;
        if (!Number.isNaN(clock) && Math.abs(lat * DEGREES) <= 90) fixes.push({ t: clock + EPOCH, lat: lat * DEGREES, lon: lon * DEGREES });
      }
    }
    at += layout.length;
  }
  return points;
}

function readLayout(view: DataView, at: number, end: number, extras: boolean): { layout: Layout; next: number } | null {
  if (at + 5 > end) return null;
  const littleEndian = view.getUint8(at + 1) === 0;
  const layout: Layout = { message: view.getUint16(at + 2, littleEndian), littleEndian, length: 0, time: -1, lat: -1, lon: -1 };
  let count = view.getUint8(at + 4);
  let next = at + 5;
  if (next + count * 3 > end) return null;
  for (; count > 0; count--, next += 3) {
    const field = view.getUint8(next);
    const size = view.getUint8(next + 1);
    if (size === 4) {
      if (field === TIMESTAMP) layout.time = layout.length;
      else if (field === LATITUDE) layout.lat = layout.length;
      else if (field === LONGITUDE) layout.lon = layout.length;
    }
    layout.length += size;
  }
  if (extras) {
    // Fields added by apps. Their meaning doesn't matter, only their length.
    if (next >= end) return null;
    count = view.getUint8(next++);
    if (next + count * 3 > end) return null;
    for (; count > 0; count--, next += 3) layout.length += view.getUint8(next + 1);
  }
  return { layout, next };
}
