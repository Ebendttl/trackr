import { expect, test } from 'vitest';
import { ERROR_MODEL as M } from '../src/engine/error-model';
import { normals, rngFor } from '../src/engine/random';
import { Route } from '../src/engine/route';
import { type Moments, NormalTable, Smoother } from '../src/engine/smoother';

const SECONDS = 400;
const WANDER = 0.01;

/** A square block, so that error across the road on one side is error along it on the next. */
const square = new Route(
  [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 200 },
    { x: 0, y: 200 },
  ],
  true,
);

/** A run whose errors really do follow the engine's model. */
function madeByTheModel(seed: string): { moments: Moments; truth: Float64Array } {
  const g = normals(rngFor(seed));
  const truth = new Float64Array(SECONDS);
  const of = () => new Float64Array(SECONDS);
  const m: Moments = {
    t: Float64Array.from({ length: SECONDS }, (_, i) => i),
    zx: of(), zy: of(), dx: of(), dy: of(), step: of(), extra: of(),
    local: of().fill(1), loose: of().fill(1),
  };
  let v = 3;
  const fade = (dt: number, over: number) => Math.exp(-dt / over);
  let [lane, ax, ay, bx, by] = [M.lane * g(), M.slow * g(), M.slow * g(), M.fast * g(), M.fast * g()];
  const next = (was: number, f: number, size: number) => was * f + size * Math.sqrt(1 - f * f) * g();
  const at = new Float64Array(4);
  for (let i = 0; i < SECONDS; i++) {
    if (i > 0) {
      const push = Math.sqrt(WANDER) * g();
      truth[i] = truth[i - 1]! + v + push / 2 + Math.sqrt(WANDER / 12) * g();
      v += push;
      m.step[i] = Math.abs(truth[i]! - truth[i - 1]!);
      lane = next(lane, fade(m.step[i]!, M.laneMetres), M.lane);
      ax = next(ax, fade(1, M.slowSeconds), M.slow);
      ay = next(ay, fade(1, M.slowSeconds), M.slow);
      bx = next(bx, fade(1, M.fastSeconds), M.fast);
      by = next(by, fade(1, M.fastSeconds), M.fast);
    }
    square.sample(truth[i]!, at);
    m.dx[i] = at[2]!;
    m.dy[i] = at[3]!;
    m.zx[i] = truth[i]! * at[2]! - lane * at[3]! + ax + bx + M.jitter * g();
    m.zy[i] = truth[i]! * at[3]! + lane * at[2]! + ay + by + M.jitter * g();
  }
  return { moments: m, truth };
}

test('ranges are right when the model is right', { timeout: 60_000 }, () => {
  const draws = 200;
  const table = new NormalTable(normals(rngFor('table')));
  let position = 0;
  let split = 0;
  const runs = 300;
  for (let r = 0; r < runs; r++) {
    const { moments, truth } = madeByTheModel(`run ${r}`);
    const s = new Smoother(moments, M, WANDER, { s: 0, sVar: 100, v: 3, vVar: 1 }).draw(draws, table, rngFor(`draw ${r}`));
    const rank = (value: (d: number) => number, true_: number) => {
      let below = 0;
      for (let d = 0; d < draws; d++) if (value(d) < true_) below++;
      return below / draws > 0.05 && below / draws < 0.95;
    };
    if (rank((d) => s[d * SECONDS + 300]!, truth[300]!)) position++;
    // The distance covered between two moments: drift they share must cancel.
    if (rank((d) => s[d * SECONDS + 330]! - s[d * SECONDS + 100]!, truth[330]! - truth[100]!)) split++;
  }
  // 300 runs pin 90% to within about 5 points.
  expect(position / runs).toBeGreaterThan(0.85);
  expect(position / runs).toBeLessThan(0.95);
  expect(split / runs).toBeGreaterThan(0.85);
  expect(split / runs).toBeLessThan(0.95);
});

test('the drawn runs agree with the exact answer', () => {
  const { moments } = madeByTheModel('check');
  const smoother = new Smoother(moments, M, WANDER, { s: 0, sVar: 100, v: 3, vVar: 1 });
  const exact = smoother.progress();
  const draws = 2000;
  const s = smoother.draw(draws, new NormalTable(normals(rngFor('t'))), rngFor('d'));
  for (const i of [0, 50, 200, 399]) {
    let sum = 0;
    for (let d = 0; d < draws; d++) sum += s[d * SECONDS + i]!;
    expect(sum / draws).toBeCloseTo(exact[i]!, 0);
  }
});
