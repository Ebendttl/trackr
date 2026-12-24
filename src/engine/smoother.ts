import type { ErrorModel } from './error-model';
import type { Rng } from './random';

/** progress, speed, lane, slow error x and y, fast error x and y */
const N = 7;
const NN = N * N;

/** What the filter is told about each moment. `y` is NaN where there was no fix. */
export interface Moments {
  t: Float64Array;
  /** The fix, rewritten so that progress enters in a straight line (see `linearise`). */
  zx: Float64Array;
  zy: Float64Array;
  /** Direction of the route there. */
  dx: Float64Array;
  dy: Float64Array;
  /** Metres covered since the moment before, for how fast the lane changes. */
  step: Float64Array;
  /** Extra noise given to fixes that don't fit, in m². */
  extra: Float64Array;
  /** How much worse than usual the signal is here, 1 or more. */
  local: Float64Array;
  /** The least freedom speed is given here, in the same units as `wander`. */
  restless: Float64Array;
}

export interface Start {
  s: number;
  sVar: number;
  v: number;
  vVar: number;
}

/**
 * A Kalman filter over seven hidden numbers, kept so that it can be run
 * backwards afterwards. The filter knows that a fix is the runner's true place
 * plus a lane offset plus two drifting errors, and splits the blame between them.
 *
 * On a straight road the error along the road can't be seen, so its uncertainty
 * stays. After a bend, what was sideways error is now error along the road, and
 * the filter carries what it learned across.
 */
export class Smoother {
  logLikelihood = 0;
  readonly #n: number;
  readonly #mean: Float64Array;
  readonly #cov: Float64Array;
  readonly #priorMean: Float64Array;
  readonly #priorCov: Float64Array;
  #gain: Float64Array | null = null;
  #root: Float64Array | null = null;
  readonly #fade: Float64Array;

  constructor(
    readonly moments: Moments,
    model: ErrorModel,
    wander: number,
    start: Start,
    /** Refuse any fix more surprising than this, and mark it in `moments.extra`. */
    refuse = Infinity,
  ) {
    const n = moments.t.length;
    this.#n = n;
    this.#mean = new Float64Array(n * N);
    this.#cov = new Float64Array(n * NN);
    this.#priorMean = new Float64Array(n * N);
    this.#priorCov = new Float64Array(n * NN);
    this.#fade = new Float64Array(n * 3);
    this.#filter(model, wander, start, refuse);
  }

  #filter(model: ErrorModel, wander: number, start: Start, refuse: number): void {
    const { t, zx, zy, dx, dy, step, extra, local, restless } = this.moments;
    const slow2 = model.slow ** 2;
    const fast2 = model.fast ** 2;
    const lane2 = model.lane ** 2;
    const jitter2 = model.jitter ** 2;
    const m = new Float64Array(N);
    const P = new Float64Array(NN);
    m[0] = start.s;
    m[1] = start.v;
    P[0] = start.sVar;
    P[8] = start.vVar;
    P[16] = lane2;
    P[24] = P[32] = slow2;
    P[40] = P[48] = fast2 * local[0]! ** 2;
    const hx = new Float64Array(N);
    const hy = new Float64Array(N);
    let total = 0;

    for (let i = 0; i < this.#n; i++) {
      if (i > 0) {
        const dt = t[i]! - t[i - 1]!;
        const fl = Math.exp(-step[i]! / model.laneMetres);
        const fa = Math.exp(-dt / model.slowSeconds);
        const fb = Math.exp(-dt / model.fastSeconds);
        this.#fade[i * 3] = fl;
        this.#fade[i * 3 + 1] = fa;
        this.#fade[i * 3 + 2] = fb;
        m[0]! += m[1]! * dt;
        m[2]! *= fl;
        m[3]! *= fa;
        m[4]! *= fa;
        m[5]! *= fb;
        m[6]! *= fb;
        carry(P, dt, fl, fa, fb);
        const q = Math.max(wander, restless[i]!);
        P[0]! += (q * dt * dt * dt) / 3;
        P[1]! += (q * dt * dt) / 2;
        P[7]! += (q * dt * dt) / 2;
        P[8]! += q * dt;
        P[16]! += lane2 * (1 - fl * fl);
        P[24]! += slow2 * (1 - fa * fa);
        P[32]! += slow2 * (1 - fa * fa);
        const f2 = fast2 * local[i]! ** 2 * (1 - fb * fb);
        P[40]! += f2;
        P[48]! += f2;
      }
      this.#priorMean.set(m, i * N);
      this.#priorCov.set(P, i * NN);

      if (!Number.isNaN(zx[i]!)) {
        const ux = dx[i]!;
        const uy = dy[i]!;
        // P times each row of the measurement: along the road, across it, plus both errors.
        for (let r = 0; r < N; r++) {
          const o = r * N;
          hx[r] = P[o]! * ux - P[o + 2]! * uy + P[o + 3]! + P[o + 5]!;
          hy[r] = P[o]! * uy + P[o + 2]! * ux + P[o + 4]! + P[o + 6]!;
        }
        const noise = jitter2 + extra[i]!;
        let a = hx[0]! * ux - hx[2]! * uy + hx[3]! + hx[5]! + noise;
        const b = hy[0]! * ux - hy[2]! * uy + hy[3]! + hy[5]!;
        let d = hy[0]! * uy + hy[2]! * ux + hy[4]! + hy[6]! + noise;
        let det = a * d - b * b;
        const ex = zx[i]! - (m[0]! * ux - m[2]! * uy + m[3]! + m[5]!);
        const ey = zy[i]! - (m[0]! * uy + m[2]! * ux + m[4]! + m[6]!);
        if (refuse < Infinity && (d * ex * ex - 2 * b * ex * ey + a * ey * ey) / det > refuse) {
          // Give it so little weight that the next fix is judged against the
          // old course, not this one. That way a whole jump is refused, not
          // just its first fix. If the runner really did move, doubt about where
          // they are grows until the new place is believable.
          extra[i] = ex * ex + ey * ey;
          a += extra[i]!;
          d += extra[i]!;
          det = a * d - b * b;
        }
        const wx = (d * ex - b * ey) / det;
        const wy = (a * ey - b * ex) / det;
        const miss = ex * wx + ey * wy;
        total -= 0.5 * (miss + Math.log(det));
        for (let r = 0; r < N; r++) m[r]! += hx[r]! * wx + hy[r]! * wy;
        for (let r = 0; r < N; r++) {
          const kx = (d * hx[r]! - b * hy[r]!) / det;
          const ky = (a * hy[r]! - b * hx[r]!) / det;
          for (let c = r; c < N; c++) {
            const value = P[r * N + c]! - kx * hx[c]! - ky * hy[c]!;
            P[r * N + c] = value;
            P[c * N + r] = value;
          }
        }
      }
      this.#mean.set(m, i * N);
      this.#cov.set(P, i * NN);
    }
    this.logLikelihood = total;
  }

  /** The backward gains, worked out once and shared by the mean and every draw. */
  #prepare(withRoots: boolean): Float64Array {
    const n = this.#n;
    if (!this.#gain) {
      this.#gain = new Float64Array(n * NN);
      const chol = new Float64Array(NN);
      const row = new Float64Array(N);
      for (let i = 0; i < n - 1; i++) {
        const next = (i + 1) * NN;
        cholesky(this.#priorCov, next, chol, 0);
        const dt = this.moments.t[i + 1]! - this.moments.t[i]!;
        const fl = this.#fade[(i + 1) * 3]!;
        const fa = this.#fade[(i + 1) * 3 + 1]!;
        const fb = this.#fade[(i + 1) * 3 + 2]!;
        for (let r = 0; r < N; r++) {
          const o = i * NN + r * N;
          const C = this.#cov;
          row[0] = C[o]! + dt * C[o + 1]!;
          row[1] = C[o + 1]!;
          row[2] = C[o + 2]! * fl;
          row[3] = C[o + 3]! * fa;
          row[4] = C[o + 4]! * fa;
          row[5] = C[o + 5]! * fb;
          row[6] = C[o + 6]! * fb;
          solve(chol, row);
          this.#gain.set(row, o);
        }
      }
    }
    if (withRoots && !this.#root) {
      const G = this.#gain;
      this.#root = new Float64Array(n * NN);
      const left = new Float64Array(NN);
      const GP = new Float64Array(NN);
      for (let i = 0; i < n; i++) {
        const o = i * NN;
        for (let k = 0; k < NN; k++) left[k] = this.#cov[o + k]!;
        if (i < n - 1) {
          const next = (i + 1) * NN;
          for (let r = 0; r < N; r++)
            for (let c = 0; c < N; c++) {
              let sum = 0;
              for (let k = 0; k < N; k++) sum += G[o + r * N + k]! * this.#priorCov[next + k * N + c]!;
              GP[r * N + c] = sum;
            }
          for (let r = 0; r < N; r++)
            for (let c = 0; c < N; c++) {
              let sum = 0;
              for (let k = 0; k < N; k++) sum += GP[r * N + k]! * G[o + c * N + k]!;
              left[r * N + c]! -= sum;
            }
        }
        cholesky(left, 0, this.#root, o);
      }
    }
    return this.#gain;
  }

  /** The most likely progress at each moment, using fixes from before and after it. */
  progress(): Float64Array {
    const G = this.#prepare(false);
    const out = new Float64Array(this.#n);
    const x = this.#mean.slice((this.#n - 1) * N);
    const diff = new Float64Array(N);
    out[this.#n - 1] = x[0]!;
    for (let i = this.#n - 2; i >= 0; i--) {
      for (let k = 0; k < N; k++) diff[k] = x[k]! - this.#priorMean[(i + 1) * N + k]!;
      for (let r = 0; r < N; r++) {
        let sum = this.#mean[i * N + r]!;
        for (let k = 0; k < N; k++) sum += G[i * NN + r * N + k]! * diff[k]!;
        x[r] = sum;
      }
      out[i] = x[0]!;
    }
    return out;
  }

  /**
   * Draws whole runs that all fit the recording, each a complete guess at where
   * the athlete was at every moment. Row d of the result is the progress of draw d.
   */
  draw(draws: number, normal: NormalTable, rng: Rng): Float32Array {
    const n = this.#n;
    const G = this.#prepare(true);
    const L = this.#root!;
    const out = new Float32Array(draws * n);
    const x = new Float64Array(draws * N);
    const diff = new Float64Array(N);
    const z = new Float64Array(N);
    for (let i = n - 1; i >= 0; i--) {
      const o = i * NN;
      let at = normal.start(rng);
      for (let d = 0; d < draws; d++) {
        const p = d * N;
        for (let k = 0; k < N; k++) {
          z[k] = normal.at(at++);
          if (i < n - 1) diff[k] = x[p + k]! - this.#priorMean[(i + 1) * N + k]!;
        }
        for (let r = 0; r < N; r++) {
          let sum = this.#mean[i * N + r]!;
          const row = o + r * N;
          if (i < n - 1) for (let k = 0; k < N; k++) sum += G[row + k]! * diff[k]!;
          for (let k = 0; k <= r; k++) sum += L[row + k]! * z[k]!;
          x[p + r] = sum;
        }
        out[d * n + i] = x[p]!;
      }
    }
    return out;
  }
}

/** Moves the covariance forward one step: progress gains speed, everything else fades. */
function carry(P: Float64Array, dt: number, fl: number, fa: number, fb: number): void {
  for (let c = 0; c < N; c++) {
    P[c]! += dt * P[N + c]!;
    P[2 * N + c]! *= fl;
    P[3 * N + c]! *= fa;
    P[4 * N + c]! *= fa;
    P[5 * N + c]! *= fb;
    P[6 * N + c]! *= fb;
  }
  for (let r = 0; r < N; r++) {
    const o = r * N;
    P[o]! += dt * P[o + 1]!;
    P[o + 2]! *= fl;
    P[o + 3]! *= fa;
    P[o + 4]! *= fa;
    P[o + 5]! *= fb;
    P[o + 6]! *= fb;
  }
}

/** Lower Cholesky factor. Tiny negative leftovers from rounding count as zero. */
function cholesky(A: Float64Array, from: number, L: Float64Array, to: number): void {
  for (let r = 0; r < N; r++) {
    for (let c = 0; c <= r; c++) {
      let sum = A[from + r * N + c]!;
      for (let k = 0; k < c; k++) sum -= L[to + r * N + k]! * L[to + c * N + k]!;
      if (r === c) L[to + r * N + r] = Math.sqrt(Math.max(1e-10, sum));
      else L[to + r * N + c] = sum / L[to + c * N + c]!;
    }
    for (let c = r + 1; c < N; c++) L[to + r * N + c] = 0;
  }
}

/** Solves A x = b in place, given A's Cholesky factor. */
function solve(L: Float64Array, b: Float64Array): void {
  for (let r = 0; r < N; r++) {
    let sum = b[r]!;
    for (let k = 0; k < r; k++) sum -= L[r * N + k]! * b[k]!;
    b[r] = sum / L[r * N + r]!;
  }
  for (let r = N - 1; r >= 0; r--) {
    let sum = b[r]!;
    for (let k = r + 1; k < N; k++) sum -= L[k * N + r]! * b[k]!;
    b[r] = sum / L[r * N + r]!;
  }
}

/** A big table of normal numbers read from a random place each time, which is far quicker than making them. */
export class NormalTable {
  static readonly #SIZE = 1 << 17;
  readonly #values = new Float64Array(NormalTable.#SIZE);

  constructor(normal: Rng) {
    for (let i = 0; i < this.#values.length; i++) this.#values[i] = normal();
  }

  start(rng: Rng): number {
    return Math.floor(rng() * NormalTable.#SIZE);
  }

  at(i: number): number {
    return this.#values[i & (NormalTable.#SIZE - 1)]!;
  }
}
