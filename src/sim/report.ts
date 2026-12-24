import type { Judged, Pair } from './judge';

const percent = (a: number, n: number) => (n === 0 ? '   n/a' : `${((100 * a) / n).toFixed(1).padStart(5)}%`);
const holds = (p: { truth: number; low: number; high: number }) => p.truth >= p.low && p.truth <= p.high;
/** Lines land a hair apart on the ground, so equal runs can differ by hundredths. */
const real = (p: Pair) => p.closeness !== 'equal';
const wrong = (p: Pair) => p.winner !== null && (p.winner === 'first') !== p.truth > 0;
const simpleWrong = (p: Pair) => p.simple !== 0 && p.simple > 0 !== p.truth > 0;

/** Wilson 95% interval for a share. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

interface Rule {
  name: string;
  value: string;
  needs: string;
  pass: boolean;
}

export function rules(judged: readonly Judged[]): Rule[] {
  const pairs = judged.flatMap((j) => j.pairs);
  const share = (list: readonly Pair[], test: (p: Pair) => boolean) => list.filter(test).length / list.length;
  const cover = (n: string, list: readonly Pair[]): Rule => {
    const v = share(list, holds);
    return { name: `90% ranges, ${n}`, value: `${(100 * v).toFixed(1)}% of ${list.length}`, needs: '87% to 94%', pass: v >= 0.87 && v <= 0.94 };
  };
  const conditions = byCondition(pairs).map(([name, list]) => ({ name, v: share(list, holds) }));
  const off = conditions.filter((c) => c.v < 0.82 || c.v > 0.97);
  const equal = pairs.filter((p) => !real(p));
  const named = equal.filter((p) => p.winner).length;
  const top = wilson(named, equal.length)[1];
  const called = pairs.filter((p) => real(p) && p.winner);
  const big = pairs.filter((p) => Math.abs(p.truth) >= 10);
  const refused = judged.filter((j) => j.refused).length;
  const small = pairs.filter((p) => p.winner && Math.abs(p.mid) < 2);
  const falseSmall = small.filter((p) => !real(p) || wrong(p)).length;
  const ride = pairs.filter((p) => p.conditions.includes('sport: ride'));
  const shifted = judged.filter((j) => j.moved > 0).flatMap((j) => j.pairs);
  const bands = oddsBands(pairs);
  const worst = bands.reduce((w, b) => Math.max(w, Math.abs(b.said - b.happened)), 0);
  const pct = (v: number) => `${(100 * v).toFixed(1)}%`;
  return [
    cover('separate recordings', pairs.filter((p) => p.kind === 'separate')),
    cover('laps', pairs.filter((p) => p.kind === 'laps')),
    {
      name: '90% ranges, worst condition',
      value: off.length ? off.map((c) => `${c.name} ${pct(c.v)}`).join(', ') : `${pct(Math.min(...conditions.map((c) => c.v)))} to ${pct(Math.max(...conditions.map((c) => c.v)))}`,
      needs: '82% to 97% in each',
      pass: off.length === 0,
    },
    { name: 'Equal runs given a winner', value: `${pct(named / equal.length)} of ${equal.length}, up to ${pct(top)}`, needs: 'at most 4%, up to 5%', pass: named / equal.length <= 0.04 && top <= 0.05 },
    { name: 'Named winners that are wrong', value: `${pct(called.filter(wrong).length / called.length)} of ${called.length}`, needs: 'at most 2%', pass: called.filter(wrong).length / called.length <= 0.02 },
    { name: 'Gaps of 10 s or more named right', value: `${pct(share(big, (p) => p.winner !== null && !wrong(p)))} of ${big.length}`, needs: 'at least 85%', pass: share(big, (p) => p.winner !== null && !wrong(p)) >= 0.85 },
    { name: 'Races refused or miscounted', value: `${pct(refused / judged.length)} of ${judged.length}`, needs: 'at most 3%', pass: refused / judged.length <= 0.03 },
    { name: 'Stated gap under 2 s, wrong or equal', value: `${pct(falseSmall / small.length)} of ${small.length}${small.length < 40 ? ' (UNTESTED, under 40)' : ''}`, needs: 'at most 8%', pass: falseSmall / small.length <= 0.08 },
    { name: '90% ranges, cycling', value: `${pct(share(ride, holds))} of ${ride.length}`, needs: '87% to 95%', pass: share(ride, holds) >= 0.87 && share(ride, holds) <= 0.95 },
    { name: '90% ranges, moved line', value: `${pct(share(shifted, holds))} of ${shifted.length}`, needs: '85% to 97%', pass: share(shifted, holds) >= 0.85 && share(shifted, holds) <= 0.97 },
    { name: 'Odds against what happened', value: `worst band ${(100 * worst).toFixed(1)} points out`, needs: 'within 7 points', pass: worst <= 0.07 },
  ];
}

/** Odds given to the likelier run, against how often it really was the faster. */
function oddsBands(pairs: readonly Pair[]) {
  const edges = [0.5, 0.6, 0.7, 0.8, 0.9, 0.99, 1.01];
  const all = pairs.filter(real).map((p) => ({ said: Math.max(p.odds, 1 - p.odds), right: p.odds >= 0.5 === p.truth > 0 }));
  return edges.slice(1).flatMap((to, i) => {
    const list = all.filter((p) => p.said >= edges[i]! && p.said < to);
    if (list.length === 0) return [];
    const said = list.reduce((sum, p) => sum + p.said, 0) / list.length;
    return [{ from: edges[i]!, to: Math.min(1, to), said, happened: list.filter((p) => p.right).length / list.length, n: list.length }];
  });
}

function byCondition(pairs: readonly Pair[]): [string, Pair[]][] {
  const groups = new Map<string, Pair[]>();
  for (const p of pairs) for (const c of p.conditions) groups.set(c, [...(groups.get(c) ?? []), p]);
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

export function report(judged: readonly Judged[]): string {
  const pairs = judged.flatMap((j) => j.pairs);
  const lines: string[] = ['PASS RULE'];
  for (const r of rules(judged)) lines.push(`${r.pass ? 'pass' : 'FAIL'}  ${r.name.padEnd(34)} ${r.value}   (needs ${r.needs})`);

  lines.push('', 'WRONG WINNERS                Trackr names  of those wrong | wrong over all pairs: Trackr   simple method');
  const row = (name: string, list: Pair[]) => {
    const called = list.filter((p) => p.winner);
    lines.push(
      `${name.padEnd(28)} ${percent(called.length, list.length)}        ${percent(called.filter(wrong).length, called.length)}         |                       ${percent(list.filter(wrong).length, list.length)}   ${percent(list.filter(simpleWrong).length, list.length)}   n=${list.length}`,
    );
  };
  const gaps: [string, number, number][] = [
    ['true gap under 1 s', 0, 1],
    ['1 to 2 s', 1, 2],
    ['2 to 4 s', 2, 4],
    ['4 to 10 s', 4, 10],
    ['10 s or more', 10, Infinity],
  ];
  const actual = pairs.filter(real);
  for (const [name, lo, hi] of gaps) row(name, actual.filter((p) => Math.abs(p.truth) >= lo && Math.abs(p.truth) < hi));
  row('all real gaps', actual);
  const equal = pairs.filter((p) => !real(p));
  lines.push(`equal runs: Trackr names a winner ${percent(equal.filter((p) => p.winner).length, equal.length)}, simple method ${percent(equal.filter((p) => p.simple !== 0).length, equal.length)}`);

  lines.push(`too close to call, of all real gaps: ${percent(actual.filter((p) => !p.winner).length, actual.length)}   (stop and tell the owner above 55%)`);
  lines.push('', 'STATED ODDS                  said      happened');
  for (const b of oddsBands(pairs)) lines.push(`${(100 * b.from).toFixed(0)}% to ${(100 * b.to).toFixed(0)}%`.padEnd(26) + `${percent(b.said * 1000, 1000)}   ${percent(b.happened * 1000, 1000)}   n=${b.n}`);
  lines.push('', 'EACH CONDITION               90% range holds   half-width   equal given a winner');
  for (const [name, list] of byCondition(pairs)) {
    const eq = list.filter((p) => !real(p));
    const widths = list.map((p) => (p.high - p.low) / 2).sort((a, b) => a - b);
    lines.push(`${name.padEnd(28)} ${percent(list.filter(holds).length, list.length)}   ${(widths[widths.length >> 1] ?? 0).toFixed(1).padStart(8)} s   ${percent(eq.filter((p) => p.winner).length, eq.length)}   n=${list.length}`);
  }
  for (const kind of ['separate', 'laps'] as const) {
    const list = pairs.filter((p) => p.kind === kind);
    const z = list.map((p) => ((p.truth - p.mid) / ((p.high - p.low) / 2)) * 1.645);
    const rms = Math.sqrt(z.reduce((s, v) => s + v * v, 0) / z.length);
    lines.push(`${kind}: error is ${rms.toFixed(2)} times what the range implies (1 is ideal)`);
  }
  const midway = judged.flatMap((j) => (j.midway ? [j.midway] : []));
  lines.push(`90% ranges at a random line partway: ${percent(midway.filter(holds).length, midway.length)} of ${midway.length}`);

  const shifted = judged.filter((j) => j.moved > 0);
  const theirs = shifted.flatMap((j) => j.pairs);
  const metres = shifted.map((j) => j.moved).sort((a, b) => a - b);
  lines.push(`lines moved in to recorded ground: ${percent(shifted.length, judged.length)} of races, by ${(metres[metres.length >> 1] ?? 0).toFixed(0)} m (middle) and ${(metres.at(-1) ?? 0).toFixed(0)} m (most); 90% ranges there: ${percent(theirs.filter(holds).length, theirs.length)} of ${theirs.length}`);

  const reasons = new Map<string, number>();
  for (const j of judged) if (j.refused) reasons.set(j.refused, (reasons.get(j.refused) ?? 0) + 1);
  for (const [why, n] of reasons) lines.push(`refused ${n}: ${why}`);
  const ms = judged.map((j) => j.milliseconds).sort((a, b) => a - b);
  lines.push(`time per race: middle ${ms[ms.length >> 1]?.toFixed(0)} ms, slowest ${ms.at(-1)?.toFixed(0)} ms`);
  return lines.join('\n');
}
