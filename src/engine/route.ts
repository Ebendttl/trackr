import type { Point } from './types';

/**
 * A line on the ground, measured by distance along it. Closed routes repeat:
 * distance keeps counting up, so lap three of a 400 m loop runs from 800 to 1200.
 */
export class Route {
  readonly length: number;
  readonly #at: Float64Array;

  constructor(
    readonly points: readonly Point[],
    readonly closed: boolean,
  ) {
    if (points.length < 2) throw new Error('A route needs at least two points');
    const n = points.length + (closed ? 1 : 0);
    this.#at = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const a = points[i - 1]!;
      const b = this.#vertex(i);
      this.#at[i] = this.#at[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y);
    }
    this.length = this.#at[n - 1]!;
  }

  #vertex(i: number): Point {
    return this.points[i % this.points.length]!;
  }

  /** Distance along the route of its nth point. */
  distanceOf(i: number): number {
    return this.#at[i]!;
  }

  /** Distance within one lap, or clamped to the ends of an open route. */
  wrap(s: number): number {
    if (!this.closed) return Math.min(this.length, Math.max(0, s));
    return ((s % this.length) + this.length) % this.length;
  }

  /** Position and direction at a distance. Writes x, y, and the unit direction into `out`. */
  sample(s: number, out: Float64Array): void {
    const at = this.wrap(s);
    let lo = 0;
    let hi = this.#at.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.#at[mid]! <= at) lo = mid;
      else hi = mid;
    }
    const a = this.#vertex(lo);
    const b = this.#vertex(lo + 1);
    const span = this.#at[lo + 1]! - this.#at[lo]! || 1;
    const dx = (b.x - a.x) / span;
    const dy = (b.y - a.y) / span;
    // Off the end of an open route, carry straight on.
    const along = this.closed ? at - this.#at[lo]! : s - this.#at[lo]!;
    out[0] = a.x + dx * along;
    out[1] = a.y + dy * along;
    out[2] = dx;
    out[3] = dy;
  }

  /** The same line with a point every `step` metres or slightly less. */
  resampled(step: number): Route {
    const n = Math.max(this.closed ? 3 : 1, Math.ceil(this.length / step));
    const buffer = new Float64Array(4);
    const points: Point[] = [];
    for (let i = 0; i < n + (this.closed ? 0 : 1); i++) {
      this.sample((i * this.length) / n, buffer);
      points.push({ x: buffer[0]!, y: buffer[1]! });
    }
    return new Route(points, this.closed);
  }
}
