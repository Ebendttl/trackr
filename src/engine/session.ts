import { median } from './clean';
import { ERROR_MODEL, type ErrorModel, FAST_SECONDS, FAST_SIZES, SIZE_SPREAD, SLOW_SIZES, WANDER } from './error-model';
import type { Match } from './match';
import { normals, rngFor } from './random';
import type { Route } from './route';
import { type Moments, NormalTable, Smoother, type Start } from './smoother';
import type { Track } from './types';

/** Between fixes further apart than this, extra moments let speed vary in the gap. */
const LONGEST_STEP = 3.1;
/** Squared surprise that a well-behaved fix exceeds about once in 5,000. */
const SURPRISING = 17;
/** A line this close beyond the first or last fix can still be timed, in metres. */
const OVERRUN = 15;

let sharedNormals: NormalTable | undefined;

/**
 * Everything one recording says about when its athlete passed each point of the
 * route, as many complete runs that all fit it equally well.
 *
 * A whole recording is handled at once, laps and all. That is what keeps errors
 * that laps share: within one draw, every lap has the same drift history.
 */
export class Session {
  readonly from: number;
  readonly to: number;
  readonly #grid: number;
  readonly #times: Float32Array;

  constructor(
    readonly track: Track,
    readonly draws: number,
    from: number,
    grid: number,
    columns: number,
    times: Float32Array,
    /** The error sizes this recording was given, averaged over what still fits it. */
    readonly error: { slow: number; fast: number },
  ) {
    this.from = from;
    this.#grid = grid;
    this.to = from + grid * (columns - 1);
    this.#times = times;
  }

  /** When each draw first reaches a distance, in seconds on the recording's own clock. */
  crossing(s: number): Float64Array | null {
    if (s < this.from - 1e-6 || s > this.to + 1e-6) return null;
    const columns = this.#times.length / this.draws;
    const at = (s - this.from) / this.#grid;
    const lo = Math.max(0, Math.min(columns - 2, Math.floor(at)));
    const f = at - lo;
    const out = new Float64Array(this.draws);
    for (let d = 0; d < this.draws; d++) {
      const a = this.#times[lo * this.draws + d]!;
      const b = this.#times[(lo + 1) * this.draws + d]!;
      out[d] = this.track.t[0]! + a + (b - a) * f;
    }
    return out;
  }
}

export interface SessionOptions {
  draws?: number;
  model?: ErrorModel;
  /** How many attempts the middle line was drawn from. */
  attempts: number;
}

export function readSession(track: Track, route: Route, match: Match, options: SessionOptions): Session | null {
  const { draws = 1000, model = ERROR_MODEL, attempts } = options;
  const nodes = layOut(track, match);
  if (!nodes) return null;
  const { t, fix, typical } = nodes;
  let progress: Float64Array = nodes.progress;
  const n = t.length;

  const loose = pauses(t, progress, fix, typical);
  const extra = new Float64Array(n);
  const start: Start = { s: progress[0]!, sVar: 100, v: typical, vVar: (0.6 * typical) ** 2 };
  const moments = (s: Float64Array, local: Float64Array) => linearise(track, route, t, fix, s, extra, local, loose);

  // The first pass refuses fixes that jump away from everything before them.
  const flat = new Float64Array(n).fill(1);
  let current: Moments = moments(progress, flat);
  progress = new Smoother(current, model, WANDER[2], start, SURPRISING).progress();
  const local = localTrouble(track, route, t, fix, progress);
  current = moments(progress, local);

  // The middle line follows each attempt a little, which hides 1/attempts of its error.
  const hidden = Math.sqrt(Math.max(0.5, 1 - 1 / attempts));
  const seen = (m: ErrorModel): ErrorModel => ({
    ...m,
    slow: m.slow * hidden,
    fast: m.fast * hidden,
    lane: m.lane * hidden,
  });
  const fit = (m: ErrorModel, w: number) => new Smoother(current, seen(m), w, start).logLikelihood;
  const unlikely = (size: number) => 0.5 * (Math.log(size) / SIZE_SPREAD) ** 2;
  let wander = best<number>(WANDER, (w) => fit(model, w));
  // For each length of life, the size of fast error that fits best.
  let guesses = FAST_SECONDS.map((fastSeconds) => {
    const size = best<number>(FAST_SIZES, (f) => fit({ ...model, fast: model.fast * f, fastSeconds }, wander) - unlikely(f));
    return { ...model, fast: model.fast * size, fastSeconds };
  });
  const leading = best(guesses, (m) => fit(m, wander));
  wander = best<number>(WANDER, (w) => fit(leading, w));
  progress = new Smoother(current, seen(leading), wander, start).progress();
  current = moments(progress, local);

  // No single answer is trusted. Each is weighed by how well it fits, and the
  // draws are shared out between them.
  guesses = guesses.flatMap((m) => SLOW_SIZES.map((size) => ({ ...m, slow: model.slow * size })));
  const fits = guesses.map((m) => fit(m, wander) - unlikely(m.slow / model.slow) - unlikely(m.fast / model.fast));
  const top = Math.max(...fits);
  const weights = fits.map((f) => Math.exp(f - top));
  const total = weights.reduce((x, y) => x + y, 0);

  const rng = rngFor(track.id, 'draws');
  const table = (sharedNormals ??= new NormalTable(normals(rngFor('normals'))));
  const shares = shareOut(weights.map((w) => w / total), draws);
  const first = progress[0]! - OVERRUN;
  const span = progress[n - 1]! + OVERRUN - first;
  const columns = Math.max(2, Math.min(4000, Math.ceil(span / 5) + 1));
  const grid = span / (columns - 1);
  const times = new Float32Array(draws * columns);
  let done = 0;
  guesses.forEach((m, k) => {
    if (shares[k] === 0) return;
    const paths = new Smoother(current, m, wander, start).draw(shares[k]!, table, rng);
    for (let d = 0; d < shares[k]!; d++) {
      crossings(paths.subarray(d * n, (d + 1) * n), t, typical, first, grid, columns, times, draws, done + d);
    }
    done += shares[k]!;
  });
  shuffleDraws(times, draws, columns, rng);
  const average = (part: 'slow' | 'fast') => guesses.reduce((sum, m, k) => sum + (m[part] * weights[k]!) / total, 0);
  return new Session(track, draws, first, grid, columns, times, { slow: average('slow'), fast: average('fast') });
}

/** Puts the fixes that are on the route on one timeline, with extra moments in the gaps. */
function layOut(track: Track, match: Match) {
  const on: number[] = [];
  for (let i = 0; i < track.t.length; i++) if (!Number.isNaN(match.s[i]!)) on.push(i);
  if (on.length < 10) return null;
  const speeds: number[] = [];
  for (let k = 5; k < on.length; k++) {
    const dt = track.t[on[k]!]! - track.t[on[k - 5]!]!;
    const v = (match.s[on[k]!]! - match.s[on[k - 5]!]!) / dt;
    if (v > 0.5) speeds.push(v);
  }
  const typical = Math.max(0.7, median(speeds) || 0.7);
  const t: number[] = [];
  const s: number[] = [];
  const fix: number[] = [];
  on.forEach((i, k) => {
    if (k > 0) {
      const from = on[k - 1]!;
      const gap = track.t[i]! - track.t[from]!;
      const parts = Math.min(400, Math.ceil(gap / LONGEST_STEP));
      for (let p = 1; p < parts; p++) {
        t.push(track.t[from]! + (gap * p) / parts);
        s.push(match.s[from]! + ((match.s[i]! - match.s[from]!) * p) / parts);
        fix.push(-1);
      }
    }
    t.push(track.t[i]!);
    s.push(match.s[i]!);
    fix.push(i);
  });
  return { t: Float64Array.from(t), progress: Float64Array.from(s), fix: Int32Array.from(fix), typical };
}

/** Speed is held fairly steady, except around stops, where it may change at once. */
function pauses(t: Float64Array, s: Float64Array, fix: Int32Array, typical: number): Float64Array {
  const n = t.length;
  const slow = new Uint8Array(n);
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    while (t[i]! - t[a]! > 5) a++;
    while (b < n - 1 && t[b]! - t[i]! < 5) b++;
    slow[i] = (s[b]! - s[a]!) / Math.max(1, t[b]! - t[a]!) < 0.4 * typical ? 1 : 0;
  }
  const loose = new Float64Array(n).fill(1);
  for (let i = 1; i < n; i++) {
    const inGap = fix[i]! < 0 || fix[i - 1]! < 0;
    if (slow[i] !== slow[i - 1] || (inGap && slow[i])) {
      for (let j = i; j >= 0 && t[i]! - t[j]! < 6; j--) loose[j] = 60;
      for (let j = i; j < n && t[j]! - t[i]! < 6; j++) loose[j] = 60;
    }
  }
  return loose;
}

/**
 * The route bends, but the filter needs straight lines. Near the current best
 * guess of progress the route is as good as straight, so each fix is measured
 * against that short tangent.
 */
function linearise(
  track: Track,
  route: Route,
  t: Float64Array,
  fix: Int32Array,
  s: Float64Array,
  extra: Float64Array,
  local: Float64Array,
  loose: Float64Array,
): Moments {
  const n = t.length;
  const m: Moments = {
    t,
    zx: new Float64Array(n).fill(NaN),
    zy: new Float64Array(n).fill(NaN),
    dx: new Float64Array(n),
    dy: new Float64Array(n),
    step: new Float64Array(n),
    extra,
    local,
    loose,
  };
  const at = new Float64Array(4);
  for (let i = 0; i < n; i++) {
    route.sample(s[i]!, at);
    m.dx[i] = at[2]!;
    m.dy[i] = at[3]!;
    if (i > 0) m.step[i] = Math.abs(s[i]! - s[i - 1]!);
    const k = fix[i]!;
    if (k >= 0) {
      m.zx[i] = track.x[k]! - at[0]! + at[2]! * s[i]!;
      m.zy[i] = track.y[k]! - at[1]! + at[3]! * s[i]!;
    }
  }
  return m;
}

/**
 * Where the track wanders much further from the line than it usually does, the
 * signal is poor, and the engine should trust it less there. Tall buildings
 * push a track along the road as well as across it; only the push across can be
 * seen, so it stands in for both.
 */
function localTrouble(track: Track, route: Route, t: Float64Array, fix: Int32Array, s: Float64Array): Float64Array {
  const n = t.length;
  const at = new Float64Array(4);
  const across = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (fix[i]! < 0) continue;
    route.sample(s[i]!, at);
    const k = fix[i]!;
    across[i] = ((track.y[k]! - at[1]!) * at[2]! - (track.x[k]! - at[0]!) * at[3]!) ** 2;
  }
  const spread = new Float64Array(n);
  let a = 0;
  let b = 0;
  let sum = 0;
  let count = 0;
  const add = (i: number, sign: number) => {
    if (Number.isNaN(across[i]!)) return;
    sum += sign * across[i]!;
    count += sign;
  };
  for (let i = 0; i < n; i++) {
    while (b < n && t[b]! - t[i]! <= 20) add(b++, 1);
    while (t[i]! - t[a]! > 20) add(a++, -1);
    spread[i] = count > 0 ? Math.sqrt(Math.max(0, sum) / count) : NaN;
  }
  const usual = Math.max(0.8, median(Array.from(spread).filter((v) => !Number.isNaN(v))));
  return spread.map((v) => (Number.isNaN(v) ? 1 : Math.min(6, Math.max(1, v / (1.7 * usual)))));
}

function best<T>(options: readonly T[], score: (option: T) => number): T {
  let top = options[0] as T;
  let topScore = -Infinity;
  for (const option of options) {
    const value = score(option);
    if (value > topScore) [top, topScore] = [option, value];
  }
  return top;
}

/** Splits a number of draws by weight, without losing any to rounding. */
export function shareOut(weights: readonly number[], draws: number): number[] {
  let carried = 0;
  let used = 0;
  return weights.map((w) => {
    carried += w * draws;
    const upTo = Math.round(carried);
    const share = upTo - used;
    used = upTo;
    return share;
  });
}

/** Reads off when one draw first reaches each grid distance. */
function crossings(
  s: Float32Array,
  t: Float64Array,
  typical: number,
  first: number,
  grid: number,
  columns: number,
  out: Float32Array,
  draws: number,
  d: number,
): void {
  const n = s.length;
  const t0 = t[0]!;
  let i = 0;
  let reached = s[0]!;
  for (let c = 0; c < columns; c++) {
    const line = first + c * grid;
    if (line <= s[0]!) {
      out[c * draws + d] = -(s[0]! - line) / typical;
      continue;
    }
    while (i < n - 1 && s[i + 1]! < line) reached = Math.max(reached, s[++i]!);
    if (i >= n - 1) out[c * draws + d] = t[n - 1]! - t0 + (line - reached) / typical;
    else {
      const f = (line - s[i]!) / (s[i + 1]! - s[i]!);
      out[c * draws + d] = t[i]! - t0 + (t[i + 1]! - t[i]!) * f;
    }
  }
}

/** Mixes the draws so that draw 1 of one recording isn't tied to draw 1 of another. */
function shuffleDraws(times: Float32Array, draws: number, columns: number, rng: () => number): void {
  for (let a = draws - 1; a > 0; a--) {
    const b = Math.floor(rng() * (a + 1));
    if (a === b) continue;
    for (let c = 0; c < columns; c++) {
      const row = c * draws;
      const held = times[row + a]!;
      times[row + a] = times[row + b]!;
      times[row + b] = held;
    }
  }
}
