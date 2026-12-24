import type { Listed } from './store';

/**
 * Short names for a set of recordings: what their owner called them, or else the
 * day they were made. The year or the time joins in only when it is needed to
 * tell two apart.
 */
export function namesFor(recordings: readonly Pick<Listed, 'id' | 'name' | 'began'>[]): Map<string, string> {
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const at = (r: { began: number }) => new Date(r.began * 1000);
  const years = new Set(recordings.map((r) => at(r).getFullYear()));
  const base = (r: (typeof recordings)[number]) => r.name ?? day.format(at(r)) + (years.size > 1 ? ` ${at(r).getFullYear()}` : '');
  const seen = new Map<string, number>();
  for (const r of recordings) seen.set(base(r), (seen.get(base(r)) ?? 0) + 1);
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const r of recordings) {
    let name = base(r);
    if (seen.get(name)! > 1) name += ` ${time.format(at(r))}`;
    const plain = name;
    for (let n = 2; used.has(name); n++) name = `${plain} (${n})`;
    used.add(name);
    out.set(r.id, name);
  }
  return out;
}
