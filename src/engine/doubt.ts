import { normals, rngFor } from './random';

/** A stretch where the recording can't be taken at its word. */
export interface Fault {
  kind: 'jump' | 'silence';
  from: number;
  to: number;
}

/**
 * How finely a crossing can be timed at best, in seconds. Receivers trail behind
 * by a varying amount and many clocks are rounded to whole seconds. A runner's
 * position error hides this. At cycling speed it is most of the doubt there is.
 */
const FLOOR = 0.08;
/** Metres over which that part of the doubt changes. */
const FLOOR_METRES = 60;

/** Fixes thrown out within this many seconds of each other are one jump. */
const SAME_JUMP = 12;
/** How far a jump leads the engine astray when it does, in metres. */
const ASTRAY = 18;
/** Seconds either side of a jump over which its effect fades. */
const REACH = 7;
/** How much each fix thrown out adds to the chance of being led astray. */
const PER_FIX = 0.015;
const MOST = 0.35;

export interface Jump {
  from: number;
  to: number;
  /** Chance that the engine was misled right at the jump. */
  chance: number;
}

/** Gathers thrown-out fixes into jumps, and judges how much harm each could do. */
export function jumpsIn(faults: readonly Fault[]): Jump[] {
  const thrown = faults.filter((f) => f.kind === 'jump').map((f) => f.from).sort((a, b) => a - b);
  const silences = faults.filter((f) => f.kind === 'silence');
  const out: (Jump & { count: number })[] = [];
  for (const t of thrown) {
    const last = out.at(-1);
    if (last && t - last.to < SAME_JUMP) {
      last.to = t;
      last.count++;
    } else out.push({ from: t, to: t, count: 1, chance: 0 });
  }
  for (const jump of out) {
    // A silence beside a jump hides where the track came back.
    const hidden = silences.some((s) => s.from < jump.to + REACH && s.to > jump.from - REACH);
    jump.chance = Math.min(MOST, 1 - Math.exp(-PER_FIX * jump.count * (hidden ? 2 : 1)));
  }
  return out;
}

/** Chance that a jump misled the engine about a crossing at time `t`. */
export function chanceAt(jump: Jump, t: number): number {
  const away = Math.max(0, jump.from - t, t - jump.to);
  return jump.chance * Math.exp(-0.5 * (away / REACH) ** 2);
}

/**
 * Adds what the error model leaves out. Near a jump, a few of the draws are moved
 * a long way and the rest not at all. That is how it goes wrong: usually the jump
 * was dealt with, and now and then the engine believed the wrong half of it.
 *
 * `times` holds one row of draws per distance, in seconds after `clock`.
 */
export function addDoubt(times: Float32Array, draws: number, grid: number, clock: number, speed: number, jumps: readonly Jump[], name: string): void {
  const columns = times.length / draws;
  const normal = normals(rngFor(name, 'doubt'));
  const uniform = rngFor(name, 'chance');

  const step = Math.max(1, Math.round(FLOOR_METRES / grid));
  let before = Float64Array.from({ length: draws }, () => FLOOR * normal());
  let after = before;
  for (let c = 0; c < columns; c++) {
    if (c % step === 0) {
      before = after;
      after = Float64Array.from({ length: draws }, () => FLOOR * normal());
    }
    // Turning from one to the other round a quarter circle keeps the size the same all the way.
    const angle = ((c % step) / step) * (Math.PI / 2);
    const a = Math.cos(angle);
    const b = Math.sin(angle);
    for (let d = 0; d < draws; d++) times[c * draws + d]! += a * before[d]! + b * after[d]!;
  }

  for (const jump of jumps) {
    const luck = Float64Array.from({ length: draws }, () => uniform());
    const shift = Float64Array.from({ length: draws }, () => (ASTRAY / speed) * normal());
    for (let c = 0; c < columns; c++) {
      const chance = chanceAt(jump, clock + middleOf(times, c, draws));
      if (chance < 0.002) continue;
      // Draws come in one after another as the chance grows, so nothing leaps as a line is dragged.
      for (let d = 0; d < draws; d++) times[c * draws + d]! += shift[d]! * Math.min(1, Math.max(0, (chance - luck[d]!) / 0.01 + 0.5));
    }
  }
}

function middleOf(times: Float32Array, column: number, draws: number): number {
  let sum = 0;
  for (let d = 0; d < draws; d++) sum += times[column * draws + d]!;
  return sum / draws;
}
