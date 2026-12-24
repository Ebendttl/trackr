/**
 * Runs the engine on simulated races and reports every line of the pass rule.
 *
 *   npx tsx scripts/evaluate.ts tune 400        tuning seeds
 *   npx tsx scripts/evaluate.ts practice 600    practice seeds, with every condition past exams used
 *   npx tsx scripts/evaluate.ts exam-1 2400     exam seeds and conditions
 */
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { type Judged, judge } from '../src/sim/judge';
import { report } from '../src/sim/report';

const [set = 'tune', count = '400', draws = '500'] = process.argv.slice(2);
/** Practice races use everything that past exams have already revealed. */
const exam = /^(exam|practice)/.test(set);

if (process.send) {
  // A worker: judge every nth race and send the results back.
  const [part, parts] = process.env.PART!.split('/').map(Number) as [number, number];
  const out: Judged[] = [];
  for (let i = part; i < Number(count); i += parts) out.push(judge(`${set}/${i}`, exam, Number(draws)));
  process.send(out, () => process.exit(0));
} else {
  const parts = Number(process.env.JOBS ?? Math.max(1, Math.min(6, availableParallelism() - 2)));
  const began = Date.now();
  const results = await Promise.all(
    Array.from({ length: parts }, (_, part) =>
      new Promise<Judged[]>((resolve, reject) => {
        const child = fork(fileURLToPath(import.meta.url), process.argv.slice(2), {
          env: { ...process.env, PART: `${part}/${parts}` },
        });
        child.once('message', (m) => resolve(m as Judged[]));
        child.once('exit', (code) => code && reject(new Error(`A worker stopped with code ${code}`)));
      }),
    ),
  );
  const judged = results.flat().sort((a, b) => Number(a.seed.split('/')[1]) - Number(b.seed.split('/')[1]));
  const text = report(judged);
  console.log(text);
  console.log(`\n${judged.length} races in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  mkdirSync('out', { recursive: true });
  writeFileSync(`out/${set}.json`, JSON.stringify(judged));
  writeFileSync(`out/${set}.txt`, text);
}
