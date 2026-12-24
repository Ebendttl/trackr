import { COLOURS } from './colours';
import { type Comparison, distanceAt, middleAt, type RaceView, roadAt, type RunView, timesAt } from './view';
import { clock, neededShown } from './words';

/**
 * Draws one instant of the show. The same moment always gives the same picture,
 * so playing, dragging, screenshots and film all go through here.
 *
 * It starts as a race on a map. Near the end the road straightens out and every
 * runner's place becomes "seconds from the line". From then on the page is a
 * timeline: the line crosses it, and each instant it sees is laid down beside
 * the one before, which is how a photo-finish camera builds its picture.
 */

/** Seconds of show: the race, the line crossing the page, and the end. */
export const RACE = 9;
export const CROSS = 4.6;
export const SHOW = RACE + CROSS;
/** How long before the crossing the road begins to straighten. */
const STRAIGHTEN = 2.4;
/** Seconds of race after the line has passed for a streak to reach its full height. */
const STRETCH = 1.1;
/** Space between the instants laid down, in pixels. */
const PITCH = 6;
/** Room kept for the times along the timeline, in pixels. */
export const AXIS = { across: 26, down: 48 };
/** Runs that aren't compared get a lane of their own beside the clock, so they never muddy the colours. */
const LANE = { row: 22, pad: 10, down: 70 };
export function laneFor(scene: Scene, size: Size): number {
  if (scene.others.length === 0) return 0;
  return size.down ? LANE.down : LANE.pad + LANE.row * (scene.others.length > 2 ? 2 : 1);
}
/** Room on a phone for the words "Too close to call", in pixels. */
export const TOO_CLOSE = 104;
/** A runner on the map: a short bar, which later stretches into a streak. */
const BAR = { long: 30, thick: 9 };

export interface Scene {
  view: RaceView;
  comparison: Comparison;
  others: RunView[];
  /** Seconds that fit across the page. It doesn't change while the line is dragged. */
  span: number;
}

export interface Size {
  width: number;
  height: number;
  /** True when time runs down the page instead of across it. */
  down: boolean;
}

/**
 * Enough seconds to show the pair at every line along the route. One scale for
 * all of them means a wider streak always means more doubt.
 */
export function spanFor(view: RaceView, comparisons: readonly Comparison[]): number {
  let widest = 0;
  for (const c of comparisons) {
    const [a, b] = c.times;
    widest = Math.max(widest, Math.max(a.high, b.high) - Math.min(a.low, b.low));
  }
  return Math.min(60, Math.max(8, widest * 1.18 + 1.2));
}

/** Race time after so many seconds of show. Quick over the map, slow at the line. */
export function raceTime(show: number, opens: number, span: number): number {
  const slow = span / CROSS;
  if (show >= RACE) return opens + (show - RACE) * slow;
  const x = Math.max(0, show) / RACE;
  const quick = opens - slow * RACE;
  // Ease away from the start, then ease down to the pace of the line.
  const eased = x < 0.12 ? (x * x) / 0.24 : x - 0.06;
  const shaped = 1 - (1 - eased / 0.94) ** 2.1;
  return slow * RACE * x + quick * shaped;
}

const smooth = (x: number) => {
  const v = Math.min(1, Math.max(0, x));
  return v * v * (3 - 2 * v);
};
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

export interface Layout {
  /** Along the timeline, in pixels from its beginning, for a time in seconds. */
  along(time: number): number;
  /** The time at the page's first edge. */
  opens: number;
  perSecond: number;
  /** Where the two compared runs sit, in pixels along the timeline. */
  first: number;
  second: number;
}

/** The page is centred on the midpoint of the two runs, so the gap always opens in the same place. */
export function layoutFor(scene: Scene, size: Size): Layout {
  const [a, b] = scene.comparison.times;
  const length = size.down ? size.height : size.width;
  const perSecond = length / scene.span;
  const opens = (a.mid + b.mid) / 2 - scene.span / 2;
  const along = (time: number) => (time - opens) * perSecond;
  return { along, opens, perSecond, first: along(a.mid), second: along(b.mid) };
}

export function draw(g: CanvasRenderingContext2D, scene: Scene, size: Size, show: number): void {
  const { width, height, down } = size;
  const { view, comparison } = scene;
  const layout = layoutFor(scene, size);
  const time = raceTime(show, layout.opens, scene.span);
  const straight = smooth((show - (RACE - STRAIGHTEN)) / STRAIGHTEN);
  const across = (down ? width - AXIS.down : height - AXIS.across) - laneFor(scene, size);
  /** Turns "along the timeline, across it" into a place on the page. */
  const place = (along: number, side: number): [number, number] => (down ? [side, along] : [along, side]);

  g.clearRect(0, 0, width, height);
  g.lineCap = 'butt';
  g.lineJoin = 'round';

  const toMap = mapFit(view, size);
  const lineAlong = Math.max(0, layout.along(time));
  const middleRun = comparison.first;
  const finish = middleAt(view, middleRun, comparison.distance);

  if (straight < 1) {
    drawRoad(g, scene, toMap, straight, (distance) => place(lineAlong + (finish - middleAt(view, middleRun, distance)) * layout.perSecond, across / 2));
  }

  // What the line has seen so far, one instant beside the next.
  if (show > RACE) {
    const passed = lineAlong;
    const grown = STRETCH * layout.perSecond;
    drawOthers(g, scene, size, layout, passed, place);
    g.globalCompositeOperation = 'multiply';
    const lanes = [across * 0.36, across * 0.64];
    comparison.streaks.forEach((times, k) => {
      const chance = instants(times, layout, down ? height : width);
      g.fillStyle = k === 0 ? COLOURS.first : COLOURS.second;
      chance.forEach((share, i) => {
        const at = i * PITCH;
        if (share < 0.07 || at > passed) return;
        const thick = share > 0.96 ? PITCH + 0.3 : Math.max(0.8, PITCH * share);
        const up = smooth((passed - at) / grown);
        const from = mix(lanes[k]! - BAR.long / 2, 0, up);
        const to = mix(lanes[k]! + BAR.long / 2, across, up);
        const [x, y] = place(at + (PITCH - thick) / 2, from);
        g.fillRect(x, y, down ? to - from : thick, down ? thick : to - from);
      });
    });
    g.globalCompositeOperation = 'source-over';
  }

  // The runners still on their way.
  const everyone = [...scene.others, comparison.second, comparison.first];
  everyone.forEach((run) => {
    const pair = run === comparison.first ? 0 : run === comparison.second ? 1 : -1;
    const due = middleAt(view, run, comparison.distance);
    if (pair < 0 && straight >= 1) return;
    if (time >= due && straight >= 1) return;
    const distance = Math.min(comparison.distance, distanceAt(view, run, Math.max(0, time)));
    const [mx, my, dx, dy] = roadAt(view, distance);
    // The pair keep to their own sides of the road, so neither can hide the other.
    const side = pair === 0 ? -9 : pair === 1 ? 9 : 0;
    const [px, py] = toMap(mx, my);
    const lane = pair === 0 ? across * 0.36 : pair === 1 ? across * 0.64 : across + laneFor(scene, size) / 2;
    const [sx, sy] = place(lineAlong + (due - time) * layout.perSecond, lane);
    const x = mix(px - dy * -side, sx, straight);
    const y = mix(py - dx * side, sy, straight);
    const mapAngle = Math.atan2(-dy, dx);
    const goal = down ? -Math.PI / 2 : Math.PI;
    let turn = goal - mapAngle;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    g.save();
    g.translate(x, y);
    g.rotate(mapAngle + turn * straight);
    const long = pair < 0 ? 12 : mix(17, BAR.long, straight);
    const thick = pair < 0 ? 5 : BAR.thick;
    g.globalAlpha = pair < 0 ? 1 - straight : 1;
    g.fillStyle = pair === 0 ? COLOURS.first : pair === 1 ? COLOURS.second : COLOURS.other;
    g.strokeStyle = COLOURS.dark;
    g.lineWidth = pair < 0 ? 0 : 2;
    g.beginPath();
    g.rect(-thick / 2, -long / 2, thick, long);
    g.fill();
    if (pair >= 0) g.stroke();
    g.restore();
  });

  drawLine(g, scene, size, toMap, straight, lineAlong, place, across, show);
  if (straight > 0) drawAxis(g, scene, size, layout, straight, lineAlong, show);
  if (show >= SHOW && !comparison.verdict.winner) drawNeeded(g, scene, size, layout, place, across);
  if (show > RACE) drawNames(g, scene, size, layout, lineAlong, show);
}

/** Chance of a finish at each instant, against the likeliest, which is 1. */
function instants(times: Float64Array, layout: Layout, length: number): Float64Array {
  const out = new Float64Array(Math.ceil(length / PITCH));
  const blur = Math.max(0.09 * layout.perSecond, PITCH);
  const reach = Math.ceil((3 * blur) / PITCH);
  for (const t of times) {
    const at = layout.along(t) / PITCH - 0.5;
    for (let i = Math.max(0, Math.floor(at - reach)); i < Math.min(out.length, at + reach); i++) {
      out[i]! += Math.exp(-0.5 * (((i - at) * PITCH) / blur) ** 2);
    }
  }
  const top = out.reduce((a, b) => Math.max(a, b), 1e-9);
  // Doubled, so that the likely middle is solid and only the doubtful edges are thin.
  return out.map((v) => Math.min(1, (2 * v) / top));
}

type ToMap = (x: number, y: number) => [number, number];

function mapFit(view: RaceView, { width, height }: Size): ToMap {
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < view.lines; i++) {
    left = Math.min(left, view.road[i * 4]!);
    right = Math.max(right, view.road[i * 4]!);
    low = Math.min(low, view.road[i * 4 + 1]!);
    high = Math.max(high, view.road[i * 4 + 1]!);
  }
  const room = 0.16 * Math.min(width, height) + 18;
  const scale = Math.min((width - 2 * room) / (right - left || 1), (height - 2 * room) / (high - low || 1));
  return (x, y) => [width / 2 + (x - (left + right) / 2) * scale, height / 2 - (y - (low + high) / 2) * scale];
}

function drawRoad(g: CanvasRenderingContext2D, scene: Scene, toMap: ToMap, straight: number, laidOut: (distance: number) => [number, number]): void {
  const { view } = scene;
  g.save();
  g.globalAlpha = 1 - smooth((straight - 0.55) / 0.45);
  g.strokeStyle = '#e7eaf0';
  g.lineWidth = mix(34, 60, straight);
  g.beginPath();
  for (let i = 0; i < view.lines; i++) {
    const distance = (view.length * i) / (view.lines - 1);
    const [mx, my] = toMap(view.road[i * 4]!, view.road[i * 4 + 1]!);
    const [sx, sy] = laidOut(distance);
    const x = mix(mx, sx, straight);
    const y = mix(my, sy, straight);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  g.restore();
}

/** The line itself: a bar across the road, then the full height of the page. */
function drawLine(
  g: CanvasRenderingContext2D,
  scene: Scene,
  size: Size,
  toMap: ToMap,
  straight: number,
  lineAlong: number,
  place: (along: number, side: number) => [number, number],
  across: number,
  show: number,
): void {
  const leaving = smooth((show - SHOW + 0.35) / 0.35);
  if (leaving >= 1) return;
  const [x, y, dx, dy] = roadAt(scene.view, scene.comparison.distance);
  const [px, py] = toMap(x, y);
  const long = 32;
  const ends: [number, number][] = [
    [px + dy * long, py + dx * long],
    [px - dy * long, py - dx * long],
  ];
  const goals = [place(lineAlong, 0), place(lineAlong, across)];
  // Whichever way round needs less turning.
  if (size.down ? ends[0]![0] > ends[1]![0] : ends[0]![1] > ends[1]![1]) ends.reverse();
  g.save();
  g.globalAlpha = 1 - leaving;
  g.strokeStyle = COLOURS.dark;
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(mix(ends[0]![0], goals[0]![0], straight), mix(ends[0]![1], goals[0]![1], straight));
  g.lineTo(mix(ends[1]![0], goals[1]![0], straight), mix(ends[1]![1], goals[1]![1], straight));
  g.stroke();
  g.restore();
}

const FONT = '"Familjen Grotesk Variable", system-ui, sans-serif';
const HEADING = '"Big Shoulders Variable", system-ui, sans-serif';

/** The clock, along the edge that time runs beside. */
function drawAxis(g: CanvasRenderingContext2D, scene: Scene, size: Size, layout: Layout, straight: number, passed: number, show: number): void {
  const { width, height, down } = size;
  const every = [1, 2, 5, 10, 15, 30, 60].find((e) => e * layout.perSecond >= (down ? 44 : 56)) ?? 60;
  g.save();
  g.globalAlpha = smooth((straight - 0.6) / 0.4);
  g.fillStyle = COLOURS.dark;
  g.font = `600 14px ${FONT}`;
  g.textBaseline = 'middle';
  const length = down ? height : width;
  if (down) g.fillRect(width - AXIS.down, 0, 2, height);
  else g.fillRect(0, height - AXIS.across, width, 2);
  for (let t = Math.ceil(layout.opens); t < layout.opens + scene.span; t++) {
    const at = layout.along(t);
    if (show < SHOW && at > passed) break;
    const main = t % every === 0;
    if (down) g.fillRect(width - AXIS.down, at - 1, main ? 9 : 5, 2);
    else g.fillRect(at - 1, height - AXIS.across, 2, main ? 8 : 4);
    if (!main || at < 24 || at > length - 24) continue;
    g.textAlign = down ? 'left' : 'center';
    if (down) g.fillText(clock(t, 0), width - AXIS.down + 13, at + 1);
    else g.fillText(clock(t, 0), at, height - 8);
  }
  g.restore();
}

/** Runs that aren't being compared: grey, in their own lane, each with its name on it. */
function drawOthers(g: CanvasRenderingContext2D, scene: Scene, size: Size, layout: Layout, passed: number, place: (along: number, side: number) => [number, number]): void {
  const { width, height, down } = size;
  const length = down ? height : width;
  const lane = laneFor(scene, size);
  const top = (down ? width - AXIS.down : height - AXIS.across) - lane;
  const rows = down ? 1 : (lane - LANE.pad) / LANE.row;
  const deep = down ? lane - LANE.pad : LANE.row - 4;
  g.font = `600 14px ${FONT}`;
  g.textBaseline = 'middle';
  const edge = down ? 26 : 84;
  const outside = [0, 0];
  const runs = scene.others
    .map((run) => ({ run, times: timesAt(scene.view, run, scene.comparison.distance), at: layout.along(middleAt(scene.view, run, scene.comparison.distance)) }))
    .sort((a, b) => a.at - b.at);
  /** Where the last name in each row ends, so names never sit on each other. */
  const ends = Array.from({ length: rows }, () => -Infinity);
  const names: [string, number, number][] = [];
  for (const { run, times, at } of runs) {
    // Too near an edge to carry a name, so it is counted there instead.
    if (at < edge || at > length - edge) {
      outside[at < edge ? 0 : 1]!++;
      continue;
    }
    if (at > passed) continue;
    const half = down ? 10 : g.measureText(run.name).width / 2 + 7;
    const row = ends.indexOf(Math.min(...ends));
    const shares = instants(times, layout, length);
    const seen = Array.from(shares).flatMap((share, i) => (share < 0.12 ? [] : [i * PITCH]));
    const [from, to] = [Math.min(...seen, at), Math.max(...seen, at) + PITCH];
    // A streak too short to show on both sides of its name has the name beside it instead.
    const beside = !down && runs.length <= rows && to - from < half * 2 + 30 && to + half * 2 < length;
    const middle = Math.max(beside ? to + half : at, ends[row]! + half);
    ends[row] = middle + half;
    const side = top + LANE.pad / 2 + row * LANE.row;
    g.fillStyle = COLOURS.other;
    shares.forEach((share, i) => {
      if (share < 0.12 || i * PITCH > passed) return;
      const thick = Math.max(0.8, PITCH * share * 0.7);
      const [x, y] = place(i * PITCH + (PITCH - thick) / 2, side);
      g.fillRect(x, y, down ? deep : thick, down ? thick : deep);
    });
    names.push([run.name, middle, side + deep / 2]);
  }
  for (const [name, along, side] of names) plate(g, name, ...place(along, side), 'center', '#3f4554');
  if (passed < length - 1) return;
  outside.forEach((count, k) => {
    if (count === 0) return;
    const along = k === 0 ? 14 : length - 14;
    plate(g, `${count} ${k === 0 ? 'earlier' : 'later'}`, ...place(along, top + lane / 2), down ? 'center' : k === 0 ? 'left' : 'right', '#3f4554');
  });
}

/** How wide the gap would have to be, drawn to the same scale as everything else. */
function drawNeeded(g: CanvasRenderingContext2D, scene: Scene, size: Size, layout: Layout, place: (along: number, side: number) => [number, number], across: number): void {
  const { needed, seconds } = scene.comparison.verdict;
  const shown = neededShown(needed, Math.abs(seconds.mid));
  const half = (shown * layout.perSecond) / 2;
  const centre = (layout.first + layout.second) / 2;
  const side = across - (size.down ? 9 : 15);
  g.strokeStyle = COLOURS.dark;
  g.lineWidth = 3;
  g.beginPath();
  for (const [from, to, a, b] of [[centre - half, centre + half, side, side], [centre - half, centre - half, side - 7, side + 7], [centre + half, centre + half, side - 7, side + 7]] as const) {
    g.moveTo(...place(from, a));
    g.lineTo(...place(to, b));
  }
  g.stroke();
  g.font = `600 14px ${FONT}`;
  g.textBaseline = 'middle';
  // In a tight place the figure alone, or the words would hide what they describe.
  const whole = `${shown} s would be enough`;
  const text = size.down || g.measureText(whole).width + 44 < half * 2 ? whole : `${shown} s`;
  if (size.down) {
    // Below the lower name if they would meet, as they do on a narrow phone.
    const later = layout.second >= layout.first ? scene.comparison.second : scene.comparison.first;
    const name = lowerName(Math.max(layout.first, layout.second), centre, TOO_CLOSE / 2 + 14);
    const time = scene.comparison.times[later === scene.comparison.first ? 0 : 1].mid;
    const left = side + 6 - g.measureText(text).width;
    g.font = `800 ${NAME_DOWN}px ${HEADING}`;
    const nameEnds = 18 + g.measureText(`${later.name} ${clock(time)}`).width;
    g.font = `600 14px ${FONT}`;
    const below = centre + half + 20;
    const meets = nameEnds + 10 > left && Math.abs(below - (name - 9)) < 24;
    plate(g, text, side + 6, Math.min(size.height - 12, meets ? name + 18 : below), 'right', COLOURS.dark);
  }
  else plate(g, text, centre, side, 'center', COLOURS.dark);
}

/** Size of the names on a phone, where time runs down the page. */
const NAME_DOWN = 25;
/** Where the lower of the two names sits on a phone: at its streak, or clear of the words in the middle. */
const lowerName = (at: number, centre: number, clear: number) => Math.max(at + 8, centre + clear + NAME_DOWN * 0.72);

/** Text on a white plate, so it can be read over any streak. */
function plate(g: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign, colour: string): void {
  const w = g.measureText(text).width;
  const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.fillStyle = '#ffffff';
  g.fillRect(left - 4, y - 10, w + 8, 20);
  g.textAlign = 'left';
  g.fillStyle = colour;
  g.fillText(text, left, y + 1);
}

/** The two names and times, at the head of their streaks. They move apart when the streaks don't. */
function drawNames(g: CanvasRenderingContext2D, scene: Scene, size: Size, layout: Layout, passed: number, show: number): void {
  const { width, down } = size;
  const { comparison } = scene;
  const big = down ? NAME_DOWN : Math.min(40, Math.max(28, width * 0.028));
  const pair = [
    { run: comparison.first, at: layout.first, time: comparison.times[0].mid },
    { run: comparison.second, at: layout.second, time: comparison.times[1].mid },
  ].sort((a, b) => a.at - b.at);
  const centre = (pair[0]!.at + pair[1]!.at) / 2;
  const clear = comparison.verdict.winner ? 40 : TOO_CLOSE / 2 + 14;
  g.fillStyle = COLOURS.dark;
  g.textBaseline = 'alphabetic';
  pair.forEach(({ run, at, time }, k) => {
    // Wait for the streak behind the name to be there.
    const ready = show >= SHOW ? 1 : (passed - at) / layout.perSecond - 0.8;
    if (ready <= 0) return;
    g.globalAlpha = Math.min(1, ready / 0.4);
    g.font = `800 ${big}px ${HEADING}`;
    if (down) {
      // Above and below the words in the middle.
      const y = k === 0 ? Math.min(at + 8, centre - clear) : lowerName(at, centre, clear);
      g.textAlign = 'left';
      g.fillText(`${run.name} ${clock(time)}`, 18, y);
    } else {
      const wide = g.measureText(run.name).width;
      const apart = wide / 2 + 10;
      const x = k === 0 ? Math.min(at, centre - apart) : Math.max(at, centre + apart);
      g.textAlign = 'center';
      g.fillText(run.name, x, 24 + big * 0.72);
      g.font = `600 17px ${FONT}`;
      g.fillText(clock(time), x, 24 + big * 0.72 + 23);
    }
    g.globalAlpha = 1;
  });
}
