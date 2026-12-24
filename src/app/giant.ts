import { type Range, rangeOf } from '../engine/verdict';
import { AXIS, laneFor, layoutFor, type Scene, type Size, TOO_CLOSE } from './stage';

/** Where the giant figures or words go, and how far they stretch from their natural size. */
export interface Fit {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

const TOP = 104;
/** The figures are set at this size and then stretched. */
export const GIANT = { size: 100, line: 84 };

const tallFor = (scene: Scene, size: Size) =>
  size.height - TOP - AXIS.across - laneFor(scene, size) - (scene.comparison.verdict.winner ? 14 : 36);

/** Short windows get fewer, longer lines. */
export function giantLines(scene: Scene, size: Size, text: string): string[] {
  if (scene.comparison.verdict.winner) return [text];
  const tall = tallFor(scene, size);
  if (!size.down && tall < 130) return [text];
  return size.down || tall < 230 ? ['Too close', 'to call'] : ['Too', 'close', 'to call'];
}

/**
 * The gap is written in the gap. The figures are as wide as the empty space
 * between the two streaks, so they squeeze as the runs close up. When it is too
 * close, the words sit on the mixed colour instead.
 */
export function fitGiant(scene: Scene, size: Size, natural: { w: number; h: number }, lines: number): Fit {
  const layout = layoutFor(scene, size);
  const won = scene.comparison.verdict.winner !== null;
  const [s0, s1] = scene.comparison.streaks;
  const [a, b] = ([rangeOf(s0, 0.98), rangeOf(s1, 0.98)] as [Range, Range]).sort((x, y) => x.mid - y.mid) as [Range, Range];
  const gap = layout.along(b.low) - layout.along(a.high);
  const spread = layout.along(b.high) - layout.along(a.low);
  const centre = (layout.first + layout.second) / 2;
  const { w, h } = natural;
  if (size.down) {
    const wide = size.width - AXIS.down - laneFor(scene, size) - 36;
    const at = { x: 18 + wide / 2, y: centre };
    if (!won) {
      const s = Math.min((wide - 8) / w, TOO_CLOSE / h);
      return { ...at, sx: s, sy: s };
    }
    // Room is up and down here, so the figures flatten as the runs close up.
    const sy = Math.min(230, Math.max(54, gap - 44)) / (h * 0.94);
    return { ...at, sy, sx: Math.min((wide * 0.8) / w, sy * 1.7) };
  }
  const tall = tallFor(scene, size);
  const at = { x: centre, y: TOP + tall / 2 };
  if (!won) {
    const s = Math.min(Math.min(lines > 2 ? 380 : 620, Math.max(210, spread * 0.8)) / w, tall / h);
    return { ...at, sx: s, sy: s };
  }
  const sx = Math.min(560, Math.max(96, gap - 44)) / w;
  const sy = Math.min(tall / (h * 0.94), sx * 2.6);
  return { ...at, sy, sx: Math.min(sx, sy * 1.3) };
}
