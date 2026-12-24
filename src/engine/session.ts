import { addDoubt, chanceAt, type Fault, type Jump, jumpsIn } from './doubt';
import { median } from './clean';
import { ALLOWANCE, ERROR_MODEL, type ErrorModel, FAST_SECONDS, FAST_SIZES, SIZE_SPREAD, SLOW_SIZES, WANDER } from './error-model';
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
export const OVERRUN = 25;
/** Moments added before the first fix and after the last, so that doubt grows there too. */
const BEYOND = 3;
/** Seconds either side over which a change of pace is judged. */
const CHANGE_OVER = 10;
/** Seconds without a usable fix that count as the signal failing. Slow watches leave 8 between fixes. */
const SILENCE = 11;
/** Freedom given to speed at a stop: enough to halt or set off within a step or two. */
const STOPPING = 1.5;

let sharedNormals: NormalTable | undefined;

/**
 * Everything one recording says about when its athlete passed each point of the
 * route, as many complete runs that all fit it equally well.
 *
 * A whole recording is handled at once, laps and all. That is what keeps errors
 * that laps share: within one draw, every lap has the same drift history.
 */
export class Session {
  /** The stretch that can be timed, which runs a little past the first and last fix. */
  readonly from: number;
  readonly to: number;
  /** The stretch between the first and last fix. */
  readonly recorded: { from: number; to: number };
  readonly #grid: number;
  readonly #times: Float32Array;

  constructor(
    readonly track: Track,
    readonly draws: number,
    /** The clock time that every stored time counts from. */
    readonly clock: number,
    from: number,
    grid: number,
    columns: number,
    times: Float32Array,
    /** The error sizes this recording was given, averaged over what still fits it. */
    readonly error: { slow: number; fast: number },
    readonly jumps: readonly Jump[],
  ) {
    this.from = from;
    this.#grid = grid;
    this.to = from + grid * (columns - 1);
    this.recorded = { from: from + OVERRUN, to: this.to - OVERRUN };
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
      out[d] = this.clock + a + (b - a) * f;
    }
    return out;
  }

  /** Chance that a jump in the signal misled the engine about when this line was crossed. */
  misled(s: number): number {
    const times = this.crossing(s);
    if (!times || this.jumps.length === 0) return 0;
    const t = times.sort()[times.length >> 1]!;
    return Math.max(...this.jumps.map((jump) => chanceAt(jump, t)));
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
  const nodes = layOut(track, route, match);
  if (!nodes) return null;
  const { t, fix, typical } = nodes;
  let progress: Float64Array = nodes.progress;
  const n = t.length;

  const restless = paceChanges(t, progress, fix, typical);
  const extra = new Float64Array(n);
  const start: Start = { s: progress[0]!, sVar: 100, v: typical, vVar: (0.6 * typical) ** 2 };
  const moments = (s: Float64Array, local: Float64Array) => linearise(track, route, t, fix, s, extra, local, restless);

  // The first pass refuses fixes that jump away from everything before them.
  const flat = new Float64Array(n).fill(1);
  let current: Moments = moments(progress, flat);
  progress = new Smoother(current, model, WANDER[2], start, SURPRISING).progress();
  const faults = findFaults(track, t, fix, extra);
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
  const first = progress[BEYOND]! - OVERRUN;
  const span = progress[n - 1 - BEYOND]! + OVERRUN - first;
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
  spread(times, draws, columns, ALLOWANCE);
  const jumps = jumpsIn(faults);
  addDoubt(times, draws, grid, t[0]!, typical, jumps, track.id);
  shuffleDraws(times, draws, columns, rng);
  const average = (part: 'slow' | 'fast') => guesses.reduce((sum, m, k) => sum + (m[part] * weights[k]!) / total, 0);
  return new Session(track, draws, t[0]!, first, grid, columns, times, { slow: average('slow'), fast: average('fast') }, jumps);
}

/** Puts the fixes that are on the route on one timeline, with extra moments in the gaps. */
function layOut(track: Track, route: Route, match: Match) {
  let on: number[] = [];
  for (let i = 0; i < track.t.length; i++) if (!Number.isNaN(match.s[i]!)) on.push(i);
  if (on.length < 10) return null;
  const speeds: number[] = [];
  for (let k = 5; k < on.length; k++) {
    const dt = track.t[on[k]!]! - track.t[on[k - 5]!]!;
    const v = (match.s[on[k]!]! - match.s[on[k - 5]!]!) / dt;
    if (v > 0.5) speeds.push(v);
  }
  const typical = Math.max(0.7, median(speeds) || 0.7);
  on = believable(track, match.s, offsets(track, route, match.s), on, typical);
  if (on.length < 10) return null;
  const t: number[] = [];
  const s: number[] = [];
  const fix: number[] = [];
  const add = (time: number, progress: number, index: number) => {
    t.push(time);
    s.push(progress);
    fix.push(index);
  };
  const beyond = (i: number, seconds: number) => add(track.t[i]! + seconds, match.s[i]! + seconds * typical, -1);
  for (let k = BEYOND; k > 0; k--) beyond(on[0]!, -3 * k);
  on.forEach((i, k) => {
    if (k > 0) {
      const from = on[k - 1]!;
      const gap = track.t[i]! - track.t[from]!;
      const parts = Math.min(400, Math.ceil(gap / LONGEST_STEP));
      for (let p = 1; p < parts; p++) {
        add(track.t[from]! + (gap * p) / parts, match.s[from]! + ((match.s[i]! - match.s[from]!) * p) / parts, -1);
      }
    }
    add(track.t[i]!, match.s[i]!, i);
  });
  for (let k = 1; k <= BEYOND; k++) beyond(on.at(-1)!, 3 * k);
  return { t: Float64Array.from(t), progress: Float64Array.from(s), fix: Int32Array.from(fix), typical };
}

/** Where fixes were thrown out as jumps, or none came for a while. */
function findFaults(track: Track, t: Float64Array, fix: Int32Array, extra: Float64Array): Fault[] {
  const used: number[] = [];
  const thrown = [...track.jumps];
  const kept = new Set<number>();
  for (let i = 0; i < t.length; i++) {
    if (fix[i]! < 0) continue;
    kept.add(fix[i]!);
    if (extra[i]! > 0) thrown.push(t[i]!);
    else used.push(t[i]!);
  }
  for (let i = 0; i < track.t.length; i++) if (!kept.has(i)) thrown.push(track.t[i]!);
  const faults: Fault[] = thrown.map((at) => ({ kind: 'jump', from: at, to: at }));
  for (let i = 1; i < used.length; i++) {
    if (used[i]! - used[i - 1]! > SILENCE) faults.push({ kind: 'silence', from: used[i - 1]!, to: used[i]! });
  }
  return faults;
}

/**
 * Speed is held fairly steady, except where the fixes plainly show it changing:
 * a stop, a start, or easing off after a finish line. Without this the engine
 * would sooner believe in a large GPS error than in a runner who slowed down.
 */
function paceChanges(t: Float64Array, s: Float64Array, fix: Int32Array, typical: number): Float64Array {
  const n = t.length;
  const slow = new Uint8Array(n);
  const restless = new Float64Array(n);
  /** Speed between the moments nearest to two times, or NaN off either end. */
  const speed = (from: number, to: number) => {
    const a = nearest(t, from);
    const b = nearest(t, to);
    return t[b]! - t[a]! < 4 ? NaN : (s[b]! - s[a]!) / (t[b]! - t[a]!);
  };
  for (let i = 0; i < n; i++) {
    slow[i] = speed(t[i]! - 5, t[i]! + 5) < 0.4 * typical ? 1 : 0;
    const change = Math.abs(speed(t[i]!, t[i]! + CHANGE_OVER) - speed(t[i]! - CHANGE_OVER, t[i]!));
    // Differences below about half a metre a second are what GPS error alone would show.
    if (change > 0.5) restless[i] = (change - 0.5) ** 2 / CHANGE_OVER;
  }
  for (let i = 1; i < n; i++) {
    const inGap = fix[i]! < 0 || fix[i - 1]! < 0;
    if (slow[i] !== slow[i - 1] || (inGap && slow[i])) {
      for (let j = i; j >= 0 && t[i]! - t[j]! < 6; j--) restless[j] = STOPPING;
      for (let j = i; j < n && t[j]! - t[i]! < 6; j++) restless[j] = STOPPING;
    }
  }
  return restless;
}

/** Metres to the left of the route at a given progress. */
function offset(track: Track, route: Route, i: number, s: number, at: Float64Array): number {
  route.sample(s, at);
  return (track.y[i]! - at[1]!) * at[2]! - (track.x[i]! - at[0]!) * at[3]!;
}

function offsets(track: Track, route: Route, s: Float64Array): Float64Array {
  const at = new Float64Array(4);
  return s.map((v, i) => (Number.isNaN(v) ? NaN : offset(track, route, i, v, at)));
}

/** Index of the moment closest to a time. */
function nearest(t: Float64Array, time: number): number {
  let lo = 0;
  let hi = t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid]! <= time) lo = mid;
    else hi = mid;
  }
  return time - t[lo]! <= t[hi]! - time ? lo : hi;
}

/**
 * Picks the fixes that tell one believable story. People don't leap forwards,
 * run backwards or skip sideways, but a poor signal does all three, often for
 * several fixes in a row. The longest chain in which every step is possible
 * leaves such a group out, whichever way it jumped.
 */
function believable(track: Track, s: Float64Array, across: Float64Array, on: readonly number[], typical: number): number[] {
  const longest = new Int32Array(on.length).fill(1);
  const from = new Int32Array(on.length).fill(-1);
  let end = 0;
  for (let k = 0; k < on.length; k++) {
    const here = on[k]!;
    for (let j = k - 1; j >= 0; j--) {
      const before = on[j]!;
      const dt = track.t[here]! - track.t[before]!;
      if (dt > 60 && k - j > 1) break;
      const ahead = s[here]! - s[before]!;
      const possible =
        (ahead > -6 && ahead < 1.8 * typical * dt + 8 && Math.abs(across[here]! - across[before]!) < 6 + 0.6 * dt) || dt > 45;
      if (possible && longest[j]! + 1 > longest[k]!) {
        longest[k] = longest[j]! + 1;
        from[k] = j;
      }
    }
    if (longest[k]! >= longest[end]!) end = k;
  }
  const chain: number[] = [];
  for (let k = end; k >= 0; k = from[k]!) chain.push(on[k]!);
  return chain.reverse();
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
  restless: Float64Array,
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
    restless,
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
  for (let i = 0; i < n; i++) if (fix[i]! >= 0) across[i] = offset(track, route, fix[i]!, s[i]!, at) ** 2;
  const strays = new Float64Array(n);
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
    strays[i] = count > 0 ? Math.sqrt(Math.max(0, sum) / count) : NaN;
  }
  const usual = Math.max(0.8, median(Array.from(strays).filter((v) => !Number.isNaN(v))));
  return strays.map((v) => (Number.isNaN(v) ? 1 : Math.min(6, Math.max(1, v / (1.7 * usual)))));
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

/** Moves every draw away from the average by a factor, line by line. Shared error stays shared. */
function spread(times: Float32Array, draws: number, columns: number, by: number): void {
  for (let c = 0; c < columns; c++) {
    const line = times.subarray(c * draws, (c + 1) * draws);
    const average = line.reduce((a, b) => a + b, 0) / draws;
    for (let d = 0; d < draws; d++) line[d] = average + (line[d]! - average) * by;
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
