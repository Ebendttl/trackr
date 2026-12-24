import type { RaceView, RunView } from './view';

/** Times are kept to a hundredth of a second, ten times finer than anything shown. */
const PER_SECOND = 100;

type Header = Omit<RaceView, 'road' | 'runs'> & { road: number[]; runs: { id: string; name: string; misled: number[] }[] };

/**
 * A finished race as a few bytes, so the demo needs no working out. Each draw is
 * stored as how much its step from the last line differs from the middle step.
 * Those are small numbers, and small numbers squeeze well.
 */
export function pack(view: RaceView): Uint8Array {
  const { road, runs, ...rest } = view;
  const header: Header = {
    ...rest,
    road: [...road].map((v, i) => Number(v.toFixed(i % 4 < 2 ? 2 : 4))),
    runs: runs.map(({ id, name, misled }) => ({ id, name, misled: [...misled].map((v) => Number(v.toFixed(4))) })),
  };
  const text = new TextEncoder().encode(JSON.stringify(header));
  const body: number[] = [];
  const put = (v: number) => {
    let n = v < 0 ? -2 * v - 1 : 2 * v;
    while (n > 127) {
      body.push((n & 127) | 128);
      n = Math.floor(n / 128);
    }
    body.push(n);
  };
  for (const run of runs) {
    let before = new Int32Array(view.draws);
    for (let line = 1; line < view.lines; line++) {
      const now = Int32Array.from({ length: view.draws }, (_, d) => Math.round(run.times[line * view.draws + d]! * PER_SECOND));
      const steps = now.map((v, d) => v - before[d]!);
      const middle = steps.slice().sort()[view.draws >> 1]!;
      put(middle);
      for (const step of steps) put(step - middle);
      before = now;
    }
  }
  const out = new Uint8Array(4 + text.length + body.length);
  new DataView(out.buffer).setUint32(0, text.length);
  out.set(text, 4);
  out.set(body, 4 + text.length);
  return out;
}

export function unpack(bytes: Uint8Array): RaceView {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const { road, runs, ...rest } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as Header;
  let at = 4 + size;
  const take = () => {
    let n = 0;
    let scale = 1;
    let byte: number;
    do {
      byte = bytes[at++]!;
      n += (byte & 127) * scale;
      scale *= 128;
    } while (byte > 127);
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  const { draws, lines } = rest;
  return {
    ...rest,
    road: Float32Array.from(road),
    runs: runs.map(({ id, name, misled }): RunView => {
      const times = new Float32Array(lines * draws);
      const middle = new Float32Array(lines);
      const now = new Int32Array(draws);
      for (let line = 1; line < lines; line++) {
        const step = take();
        for (let d = 0; d < draws; d++) {
          now[d]! += step + take();
          times[line * draws + d] = now[d]! / PER_SECOND;
        }
        const sorted = now.slice().sort();
        middle[line] = (sorted[(draws - 1) >> 1]! + sorted[draws >> 1]!) / 2 / PER_SECOND;
      }
      return { id, name, times, middle, misled: Float32Array.from(misled) };
    }),
  };
}
