import { useLayoutEffect, useRef, useState } from 'react';
import { type Range, rangeOf } from '../engine/verdict';
import { AXIS, laneFor, layoutFor, type Scene, type Size, TOO_CLOSE } from './stage';

/**
 * The gap written in the gap. The figures are as wide as the empty space between
 * the two streaks, so they squeeze as the runs close up. When the verdict is too
 * close, the words sit on the mixed colour instead.
 */
export function Giant({ scene, size, text, won }: { scene: Scene; size: Size; text: string; won: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const top = 104;
  const tall = size.height - top - AXIS.across - laneFor(scene, size) - 14;
  // Short windows get fewer, longer lines.
  const lines = won || (!size.down && tall < 130) ? [text] : size.down || tall < 230 ? ['Too close', 'to call'] : ['Too', 'close', 'to call'];

  useLayoutEffect(() => {
    const measure = () => element.current && setNatural({ w: element.current.offsetWidth, h: element.current.offsetHeight });
    measure();
    void document.fonts.load('900 100px "Big Shoulders Variable"').then(measure);
  }, [text, lines.length]);

  const layout = layoutFor(scene, size);
  const [s0, s1] = scene.comparison.streaks;
  const [a, b] = ([rangeOf(s0, 0.98), rangeOf(s1, 0.98)] as [Range, Range]).sort((x, y) => x.mid - y.mid) as [Range, Range];
  const [gapFrom, gapTo] = [layout.along(a.high), layout.along(b.low)];
  const [from, to] = [layout.along(a.low), layout.along(b.high)];
  const centre = (layout.first + layout.second) / 2;
  const n = natural ?? { w: 100, h: 100 };

  let sx: number;
  let sy: number;
  let x: number;
  let y: number;
  if (size.down) {
    const wide = size.width - AXIS.down - laneFor(scene, size) - 36;
    x = 18 + wide / 2;
    y = centre;
    if (won) {
      // Room is up and down here, so the figures flatten as the runs close up.
      sy = Math.min(230, Math.max(54, gapTo - gapFrom - 44)) / (n.h * 0.94);
      sx = Math.min((wide * 0.8) / n.w, sy * 1.7);
    } else sx = sy = Math.min(wide / n.w, TOO_CLOSE / n.h);
  } else {
    x = centre;
    y = top + tall / 2;
    if (won) {
      const wide = Math.min(560, Math.max(96, gapTo - gapFrom - 44));
      sx = wide / n.w;
      sy = Math.min(tall / (n.h * 0.94), sx * 2.6);
      sx = Math.min(sx, sy * 1.3);
    } else {
      sx = sy = Math.min(Math.min(lines.length > 2 ? 380 : 620, Math.max(210, (to - from) * 0.8)) / n.w, tall / n.h);
    }
  }

  return (
    <div className={won ? 'giant won' : 'giant'} aria-hidden="true" style={{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy}) translate(-50%, -50%)`, visibility: natural ? 'visible' : 'hidden' }} ref={element}>
      {lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}
