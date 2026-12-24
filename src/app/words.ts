import { inTwenty } from '../engine/verdict';
import type { Comparison } from './view';

/** 299.7 becomes 4:59.7. */
export function clock(seconds: number, digits = 1): string {
  const tenths = Math.round(seconds * 10 ** digits) / 10 ** digits;
  const minutes = Math.floor(tenths / 60);
  return `${minutes}:${(tenths - minutes * 60).toFixed(digits).padStart(digits ? digits + 3 : 2, '0')}`;
}

export interface Words {
  /** The verdict in full. It always says the same as the engine. */
  headline: string;
  /** What is written large on the strip. */
  giant: string;
  range: string;
  odds: string;
  /** Said when the picture and the verdict could seem to disagree. */
  colours: string | null;
  /** When it is too close: how far apart they would have had to be. */
  needed: string | null;
  cautions: string[];
}

/** Overlap from which a stranger would see green. */
const VISIBLE_MIX = 0.02;
/** Overlap below which the two look plainly apart. */
const LITTLE_MIX = 0.25;

/** The verdict in a few words, for lists. It speaks of the first run. */
export function shortWords({ verdict, finish }: Pick<Comparison, 'verdict' | 'finish'>): string {
  if (verdict.winner === null) return 'too close';
  const won = verdict.winner === 'first';
  const how = finish ? (won ? 'won' : 'lost') : won ? 'ahead' : 'behind';
  return `${how} by ${Math.abs(verdict.seconds.mid).toFixed(1)} s`;
}

/**
 * The gap a winner would need, in round figures: to a tenth below a second, then to a half.
 * It rounds up, past the gap that was measured, so it never seems to have been reached.
 */
export function neededShown(needed: number, measured: number): number {
  const step = needed <= 1 ? 10 : 2;
  const shown = Math.round(measured * 10) / 10;
  const up = Math.ceil(needed * step - 1e-6) / step;
  return up > shown ? up : (Math.floor(shown * step + 1e-6) + 1) / step;
}

const seconds = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;

/** Turns a comparison into sentences. The only place a verdict is put into words. */
export function wordsFor(c: Comparison): Words {
  const { verdict, first, second, mix } = c;
  const { low, mid, high } = verdict.seconds;
  const { likelier, wins } = inTwenty(verdict);
  const ahead = likelier === 'first' ? first.name : second.name;
  const size = (v: number) => Math.abs(v).toFixed(1);

  const cautions = verdict.cautions.map((why) =>
    why === 'jump'
      ? 'The GPS jumped near this line, so the range is wider and we are less sure.'
      : 'One recording stopped early, so the lines moved in to the last stretch they all cover. We ask for more certainty before naming a winner.',
  );

  if (verdict.winner) {
    const [winner, loser] = verdict.winner === 'first' ? [first.name, second.name] : [second.name, first.name];
    const ends = [Math.abs(low), Math.abs(high)].sort((a, b) => a - b) as [number, number];
    // At 99% the 90% range can't cross zero, but rounding may bring it there.
    return {
      headline: c.finish ? `${winner} beat ${loser} by ${size(mid)} seconds` : `${winner} was ${size(mid)} seconds ahead of ${loser}`,
      giant: size(mid),
      range: `Most likely between ${ends[0].toFixed(1)} and ${ends[1].toFixed(1)} seconds.`,
      odds: `Of 20 ways the GPS could be read, ${winner} ${c.finish ? 'wins' : 'is ahead in'} all ${wins}.`,
      colours: mix > VISIBLE_MIX ? 'The colours touch at their edges, where the least likely times are. That isn’t enough to change the winner.' : null,
      needed: null,
      cautions,
    };
  }
  // Positive means the first was faster.
  const way = (v: number) => (v > 0 ? 'faster' : 'slower');
  const span = way(low) === way(high) ? `${size(low)} and ${size(high)} s ${way(high)}` : `${size(low)} s slower and ${size(high)} s faster`;
  return {
    headline: 'Too close to call',
    giant: 'Too close to call',
    range: `${first.name} was most likely between ${span} than ${second.name}.`,
    odds: `Of 20 ways the GPS could be read, ${ahead} ${c.finish ? 'wins' : 'is ahead in'} ${wins}. That isn’t sure enough to ${c.finish ? 'name a winner' : 'say who led'}.`,
    colours: mix < LITTLE_MIX ? 'The colours barely mix, but we only name a winner when we’re at least 99% sure.' : null,
    needed: `With this GPS, it would take a gap of about ${seconds(neededShown(verdict.needed, Math.abs(mid)))} to name a winner. We measured ${size(mid)}.`,
    cautions,
  };
}
