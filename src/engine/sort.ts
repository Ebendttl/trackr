import { clean, middle, thin } from './clean';
import { byDistance, findLoop, STEP as PATH_STEP } from './laps';
import { match } from './match';
import { SHORTEST_ROUTE } from './place';
import { Plane } from './plane';
import { follows, longestSilence } from './race';
import { Route } from './route';
import { RaceError, type Recording, type Track } from './types';

/** Recordings that follow one route, and so can race. */
export interface RouteGroup {
  /** The recordings' ids, the route's first example at the front. */
  ids: string[];
  /** True when one recording goes round more than once, so it can race itself. */
  laps: boolean;
  /** Length of the route, or of one lap, in metres. */
  length: number;
}

/** Two recordings whose boxes lie further apart than this can't share a route, in degrees (about 100 m). */
const NEAR = 0.001;

interface Box {
  south: number;
  north: number;
  west: number;
  east: number;
}

/**
 * Sorts any pile of recordings into routes. Each is compared with one example of
 * every route found so far, so a hundred files take a hundred short searches and
 * not ten thousand.
 */
export function sortIntoRoutes(recordings: readonly Recording[]): { groups: RouteGroup[]; unusable: { id: string; why: string }[] } {
  const unusable: { id: string; why: string }[] = [];
  const read = recordings.flatMap((recording) => {
    // Each gets a plane of its own. One shared by two cities would be bent out of shape.
    const centre = middle(recording.fixes);
    const plane = new Plane(centre.lat, centre.lon);
    try {
      const track = thin(clean(recording, plane));
      const loop = findLoop(track);
      const path = byDistance(track);
      const covers = loop?.length ?? (path.length - 1) * PATH_STEP;
      if (covers < SHORTEST_ROUTE) throw new RaceError(`It covers only ${Math.round(covers)} m. A race needs at least ${SHORTEST_ROUTE} m.`);
      const route = loop ? new Route(loop.ring, true) : new Route(path, false);
      return [{ recording, plane, route, box: boxOf(recording), silence: longestSilence(track) }];
    } catch (error) {
      unusable.push({ id: recording.id, why: error instanceof RaceError ? error.message : 'It could not be read.' });
      return [];
    }
  });
  // Laps make the best examples, because a single lap fits one but not the other way round.
  read.sort((a, b) => Number(b.route.closed) - Number(a.route.closed) || a.silence - b.silence);

  const found: { example: (typeof read)[number]; group: RouteGroup }[] = [];
  for (const one of read) {
    const home = found.find(({ example }) => {
      if (!touch(example.box, one.box) || (example.route.closed && one.route.closed && ratio(example.route.length, one.route.length) > 1.2)) return false;
      const track: Track = thin(clean(one.recording, example.plane));
      return follows(match(track, example.route), example.route);
    });
    if (home) home.group.ids.push(one.recording.id);
    else found.push({ example: one, group: { ids: [one.recording.id], laps: one.route.closed, length: one.route.length } });
  }
  return { groups: found.map((f) => f.group), unusable };
}

const ratio = (a: number, b: number) => Math.max(a, b) / Math.min(a, b);

function boxOf({ fixes }: Recording): Box {
  const box = { south: 90, north: -90, west: 180, east: -180 };
  for (const { lat, lon } of fixes) {
    box.south = Math.min(box.south, lat);
    box.north = Math.max(box.north, lat);
    box.west = Math.min(box.west, lon);
    box.east = Math.max(box.east, lon);
  }
  return box;
}

function touch(a: Box, b: Box): boolean {
  return a.south - NEAR < b.north && b.south - NEAR < a.north && a.west - NEAR < b.east && b.west - NEAR < a.east;
}
