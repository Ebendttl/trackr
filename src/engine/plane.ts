import type { Point } from './types';

const RADIUS = 6_371_008.8;
const RAD = Math.PI / 180;

/**
 * Lays latitude and longitude on a flat plane in metres, x east and y north.
 * Over the few kilometres of a run the stretch is far below GPS error, and every
 * attempt shares the same plane, so what little there is cancels in the gaps.
 */
export class Plane {
  readonly #kx: number;
  readonly #ky = RADIUS * RAD;

  constructor(
    readonly lat0: number,
    readonly lon0: number,
  ) {
    this.#kx = RADIUS * RAD * Math.cos(lat0 * RAD);
  }

  to(lat: number, lon: number): Point {
    let dLon = lon - this.lon0;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    return { x: dLon * this.#kx, y: (lat - this.lat0) * this.#ky };
  }

  from(x: number, y: number): { lat: number; lon: number } {
    return { lat: this.lat0 + y / this.#ky, lon: this.lon0 + x / this.#kx };
  }
}
