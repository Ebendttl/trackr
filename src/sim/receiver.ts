import type { Plane } from '../engine/plane';
import { between, normals, type Rng } from '../engine/random';
import type { Fix } from '../engine/types';

/** How a made-up watch or phone goes wrong. None of it is the engine's own model. */
export interface Receiver {
  kind: string;
  /** Overall size of the errors, 1 being typical. */
  quality: number;
  /** Seconds between fixes. */
  sampling: 'every second' | 'every few seconds' | 'when it likes';
  /** Written to whole seconds, although the position was taken in between. */
  wholeSeconds: boolean;
  /** How long the receiver's own smoothing trails behind, in seconds. */
  trailing: number;
  jumps: number;
  dropouts: number;
  /** Sizes of the drifting and the quicker part, 1 being usual. */
  drift: number;
  flutter: number;
}

/** A stretch of road where buildings bend the signal, the same way each time past. */
export interface Buildings {
  from: number;
  to: number;
  push: number;
  phase: number;
}

export interface Walk {
  t: Float64Array;
  x: Float64Array;
  y: Float64Array;
  /** When recording starts and stops. The athlete was moving before and carries on after. */
  on: number;
  off: number;
  /** True distance along the road's middle, within one lap. */
  place: Float64Array;
}

export function record(walk: Walk, receiver: Receiver, buildings: readonly Buildings[], plane: Plane, rng: Rng): Fix[] {
  const normal = normals(rng);
  const n = walk.t.length;
  const dt = walk.t[1]! - walk.t[0]!;
  const q = receiver.quality;

  // Slow drift: two sine waves and a wandering part, squashed in one direction
  // because satellites are never spread evenly round the sky.
  const tilt = between(rng, 0, Math.PI);
  const squash = between(rng, 0.55, 1);
  const waves = [0, 1].map(() => ({
    period: between(rng, 500, 2400),
    a: normal() * 1.1 * q * receiver.drift,
    b: normal() * 1.1 * q * receiver.drift,
    p: between(rng, 0, 6.28),
  }));
  const slowSeconds = between(rng, 90, 400);
  const fastSeconds = between(rng, 5, 22);
  const slowFade = Math.exp(-dt / slowSeconds);
  const fastFade = Math.exp(-dt / fastSeconds);
  const slowSize = 1.5 * q * receiver.drift;
  const fastSize = between(rng, 0.6, 1.5) * q * receiver.flutter;
  let sx = normal() * slowSize;
  let sy = normal() * slowSize;
  let fx = normal() * fastSize;
  let fy = normal() * fastSize;
  // How the reflections off each building sit today, which changes over many minutes.
  const mood = buildings.map(() => ({ x: normal(), y: normal() }));
  const moodFade = Math.exp(-dt / 1100);

  let jumpLeft = 0;
  let jx = 0;
  let jy = 0;
  let quietLeft = 0;
  let next = 0;
  let ox = NaN;
  let oy = NaN;
  let vx = 0;
  let vy = 0;
  const follow = receiver.trailing > 0 ? 1 - Math.exp(-dt / receiver.trailing) : 1;
  const out: Fix[] = [];

  for (let i = 0; i < n; i++) {
    const t = walk.t[i]!;
    sx = sx * slowFade + slowSize * Math.sqrt(1 - slowFade ** 2) * normal();
    sy = sy * slowFade + slowSize * Math.sqrt(1 - slowFade ** 2) * normal();
    let bx = 0;
    let by = 0;
    let stir = 1;
    buildings.forEach((b, k) => {
      const m = mood[k]!;
      m.x = m.x * moodFade + Math.sqrt(1 - moodFade ** 2) * normal();
      m.y = m.y * moodFade + Math.sqrt(1 - moodFade ** 2) * normal();
      const into = (walk.place[i]! - b.from) / (b.to - b.from);
      if (into <= 0 || into >= 1) return;
      const depth = Math.sin(Math.PI * into);
      const swirl = Math.sin(into * 7 + b.phase);
      bx += depth * b.push * q * (0.6 * Math.cos(b.phase) + 0.6 * m.x * swirl);
      by += depth * b.push * q * (0.6 * Math.sin(b.phase) + 0.6 * m.y * swirl);
      stir = 1 + 2 * depth;
    });
    fx = fx * fastFade + fastSize * stir * Math.sqrt(1 - fastFade ** 2) * normal();
    fy = fy * fastFade + fastSize * stir * Math.sqrt(1 - fastFade ** 2) * normal();
    if (jumpLeft > 0) jumpLeft -= dt;
    else if (rng() < receiver.jumps * dt) {
      jumpLeft = between(rng, 1, 12);
      const size = between(rng, 8, 35);
      const angle = between(rng, 0, 6.28);
      jx = size * Math.cos(angle);
      jy = size * Math.sin(angle);
    } else jx = jy = 0;

    const along = waves.reduce((sum, w) => sum + w.a * Math.sin((6.283 * t) / w.period + w.p), 0) + sx;
    const across = (waves.reduce((sum, w) => sum + w.b * Math.cos((6.283 * t) / w.period + w.p), 0) + sy) * squash;
    const seenX = walk.x[i]! + along * Math.cos(tilt) - across * Math.sin(tilt) + fx + bx + jx;
    const seenY = walk.y[i]! + along * Math.sin(tilt) + across * Math.cos(tilt) + fy + by + jy;

    // The receiver smooths what it sees, and so runs a little wide of corners and stops.
    if (Number.isNaN(ox)) [ox, oy] = [seenX, seenY];
    const missX = seenX - (ox + vx * dt);
    const missY = seenY - (oy + vy * dt);
    ox += vx * dt + follow * missX;
    oy += vy * dt + follow * missY;
    if (receiver.trailing > 0) {
      vx += ((follow * follow) / (2 * dt)) * missX;
      vy += ((follow * follow) / (2 * dt)) * missY;
    }

    if (t < walk.on || t > walk.off) continue;
    if (quietLeft > 0) {
      quietLeft -= dt;
      continue;
    }
    if (rng() < receiver.dropouts * dt) quietLeft = between(rng, 5, 45);
    if (t < next) continue;
    next =
      receiver.sampling === 'every second'
        ? t + 1 - dt / 2
        : receiver.sampling === 'every few seconds'
          ? t + 4 - dt / 2
          : t + between(rng, 1, 8);
    const { lat, lon } = plane.from(ox + 0.05 * normal(), oy + 0.05 * normal());
    out.push({
      t: receiver.wholeSeconds ? Math.floor(t) : t,
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
    });
  }
  return out;
}
