import { Route } from '../engine/route';
import type { Point } from '../engine/types';
import { between, pick, type Rng } from '../engine/random';

/** The true middle of a made-up road or track, in metres. */
export interface Ground {
  shape: string;
  route: Route;
}

type Shape = (rng: Rng) => Ground;

/** Rounds the corners of a line by walking each one as a short curve. */
function rounded(corners: readonly Point[], closed: boolean, radius: number): Point[] {
  const out: Point[] = [];
  const n = corners.length;
  corners.forEach((corner, i) => {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(corner);
      return;
    }
    const before = corners[(i - 1 + n) % n]!;
    const after = corners[(i + 1) % n]!;
    const toward = (to: Point) => {
      const d = Math.hypot(to.x - corner.x, to.y - corner.y);
      const r = Math.min(radius, d * 0.45);
      return { x: corner.x + ((to.x - corner.x) * r) / d, y: corner.y + ((to.y - corner.y) * r) / d };
    };
    const a = toward(before);
    const b = toward(after);
    for (let k = 0; k <= 8; k++) {
      const f = k / 8;
      const u = 1 - f;
      out.push({
        x: u * u * a.x + 2 * u * f * corner.x + f * f * b.x,
        y: u * u * a.y + 2 * u * f * corner.y + f * f * b.y,
      });
    }
  });
  return out;
}

function turned(points: Point[], rng: Rng): Point[] {
  const angle = between(rng, 0, 2 * Math.PI);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return points.map((p) => ({ x: c * p.x - s * p.y, y: s * p.x + c * p.y }));
}

function made(shape: string, points: Point[], closed: boolean, rng: Rng): Ground {
  return { shape, route: new Route(turned(points, rng), closed).resampled(2) };
}

/** A standard 400 m running track. */
const track: Shape = (rng) => {
  const straight = 84.39;
  const r = (400 - 2 * straight) / (2 * Math.PI);
  const points: Point[] = [];
  for (let k = 0; k <= 40; k++) {
    const a = -Math.PI / 2 + (Math.PI * k) / 40;
    points.push({ x: straight / 2 + r * Math.cos(a), y: r * Math.sin(a) });
  }
  for (let k = 0; k <= 40; k++) {
    const a = Math.PI / 2 + (Math.PI * k) / 40;
    points.push({ x: -straight / 2 + r * Math.cos(a), y: r * Math.sin(a) });
  }
  return made('track', points, true, rng);
};

/** Round the block. */
const block: Shape = (rng) => {
  const w = between(rng, 180, 520);
  const h = between(rng, 110, 330);
  const notch = between(rng, 0.3, 0.7);
  const corners = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h * notch },
    { x: w * 0.7, y: h * notch },
    { x: w * 0.7, y: h },
    { x: 0, y: h },
  ];
  return made('block', rounded(corners, true, between(rng, 5, 12)), true, rng);
};

/** A winding path round a park. */
const park: Shape = (rng) => {
  const size = between(rng, 150, 330);
  const waves = [2, 3, 5].map((k) => ({ k, a: between(rng, 0.03, 0.3 / k), p: between(rng, 0, 6.28) }));
  const points = Array.from({ length: 240 }, (_, i) => {
    const a = (i / 240) * 2 * Math.PI;
    const r = size * (1 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * a + w.p), 0));
    return { x: r * Math.cos(a), y: 0.8 * r * Math.sin(a) };
  });
  return made('park', points, true, rng);
};

function wander(rng: Rng, legs: number, shortest: number, longest: number, turns: readonly number[]): Point[] {
  const corners: Point[] = [{ x: 0, y: 0 }];
  let direction = 0;
  for (let i = 0; i < legs; i++) {
    const last = corners.at(-1)!;
    const d = between(rng, shortest, longest);
    corners.push({ x: last.x + d * Math.cos(direction), y: last.y + d * Math.sin(direction) });
    // Turn back the other way as often as not, so the road doesn't curl over itself.
    direction = Math.abs(direction) > 0.9 ? direction - Math.sign(direction) * pick(rng, turns) : direction + pick(rng, [-1, 1]) * pick(rng, turns);
  }
  return corners;
}

/** Street to street across a town. */
const streets: Shape = (rng) =>
  made('streets', rounded(wander(rng, Math.round(between(rng, 5, 11)), 120, 450, [0.5, 0.9, 1.4]), false, 8), false, rng);

/** Only in the exam: up a road and back down the other side of it. */
const thereAndBack: Shape = (rng) => {
  const out = rounded(wander(rng, 4, 200, 450, [0.3, 0.7]), false, 10);
  const line = new Route(out, false).resampled(5);
  const at = new Float64Array(4);
  const back: Point[] = [];
  for (let s = line.length; s >= 0; s -= 5) {
    line.sample(s, at);
    back.push({ x: at[0]! - 5 * at[3]!, y: at[1]! + 5 * at[2]! });
  }
  return made('there and back', [...line.points, ...back], false, rng);
};

/** Only in the exam: a long road with hardly a bend, where error along it can't be seen. */
const straight: Shape = (rng) =>
  made('straight', rounded(wander(rng, 3, 500, 1100, [0.06, 0.15]), false, 60), false, rng);

/** Only in the exam: a loop that crosses itself. */
const eight: Shape = (rng) => {
  const a = between(rng, 160, 340);
  const points = Array.from({ length: 300 }, (_, i) => {
    const t = (i / 300) * 2 * Math.PI;
    return { x: a * Math.sin(t), y: a * 0.75 * Math.sin(t) * Math.cos(t) * 1.6 };
  });
  return made('figure of eight', points, true, rng);
};

/** First met in exam 2: along a road, round a loop, and home by the same road. */
const lollipop: Shape = (rng) => {
  const stick = between(rng, 350, 800);
  const r = between(rng, 90, 200);
  const loop: Point[] = [];
  for (let k = 0; k <= 60; k++) {
    const a = Math.PI + (2 * Math.PI * k) / 60;
    loop.push({ x: stick + r + r * Math.cos(a), y: r * Math.sin(a) * 0.85 });
  }
  const road = (side: number) => [0, 0.35, 0.7, 0.96].map((f) => ({ x: stick * f, y: side + 25 * Math.sin(f * Math.PI) }));
  return made('lollipop', rounded([...road(-2), ...loop, ...road(2).reverse()], false, 6), false, rng);
};

/** First met in exam 2: a loop that doubles back beside itself, one path 35 to 60 m from the next. */
const hairpins: Shape = (rng) => {
  const w = between(rng, 160, 320);
  const gap = between(rng, 35, 60);
  const corners = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: gap },
    { x: 40, y: gap },
    { x: 40, y: 2 * gap },
    { x: w, y: 2 * gap },
    { x: w, y: 3 * gap },
    { x: 0, y: 3 * gap },
  ];
  return made('hairpins', rounded(corners, true, between(rng, 6, 14)), true, rng);
};

/** First met in exam 3: across a town on short blocks, turning a square corner at every one. */
const staircase: Shape = (rng) => {
  const corners: Point[] = [{ x: 0, y: 0 }];
  const count = Math.round(between(rng, 9, 17));
  for (let i = 0; i < count; i++) {
    const last = corners.at(-1)!;
    const d = between(rng, 60, 160);
    corners.push(i % 2 ? { x: last.x, y: last.y + d } : { x: last.x + d, y: last.y });
  }
  return made('staircase', rounded(corners, false, 5), false, rng);
};

/** First met in exam 3: two loops joined by a road run in both directions. */
const dumbbell: Shape = (rng) => {
  const r = between(rng, 55, 110);
  const half = between(rng, 120, 260);
  const bell = (side: 1 | -1) =>
    Array.from({ length: 41 }, (_, k) => {
      const a = -Math.PI * 0.92 + (Math.PI * 1.84 * k) / 40;
      return { x: side * (half + r * Math.cos(a)), y: side * r * Math.sin(a) };
    });
  return made('dumbbell', [...bell(1), ...bell(-1)], true, rng);
};

export const TUNING = { laps: [track, block, park], separate: [streets, park, block] } as const;
const EXAM_1 = {
  laps: [track, block, park, eight],
  separate: [streets, park, block, thereAndBack, straight],
} as const;
const EXAM_2 = { laps: [...EXAM_1.laps, hairpins], separate: [...EXAM_1.separate, lollipop] } as const;
const EXAM_3 = { laps: [...EXAM_2.laps, dumbbell], separate: [...EXAM_2.separate, staircase] } as const;
/** Each exam brings shapes that no earlier work has seen, and an old exam can still be run again. */
export const examShapes = (seed: string) => (seed.startsWith('exam-3') ? EXAM_3 : seed.startsWith('exam-1') ? EXAM_1 : EXAM_2);
