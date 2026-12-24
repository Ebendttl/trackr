import { type DemoName } from './demo/races';
import { unpack } from './pack';
import type { RaceView } from './view';
import type { Answer, Ask, Jobs } from './worker';

/** Hands one job to a worker of its own, which stops as soon as it is done or no longer wanted. */
export function work<K extends keyof Jobs>(job: K, what: Jobs[K]['ask'], stop?: AbortSignal): Promise<Jobs[K]['answer']> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const end = () => worker.terminate();
    stop?.addEventListener('abort', end);
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      end();
      if (data.ok) resolve(data.answer as Jobs[K]['answer']);
      else reject(new Error(data.why));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      end();
      reject(new Error('Trackr couldn’t start its worker in this browser.'));
    };
    worker.postMessage({ job, what } as Ask);
  });
}

/** A demo race, ready made. If that can't be had, the engine works it out here instead. */
export async function demo(name: DemoName, stop?: AbortSignal): Promise<RaceView> {
  try {
    const found = await fetch(`/demo/${name}.race`, { signal: stop });
    if (!found.ok || !found.body) throw new Error('missing');
    return unpack(new Uint8Array(await new Response(found.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
  } catch (error) {
    if (stop?.aborted) throw error;
    return work('demo', name, stop);
  }
}
