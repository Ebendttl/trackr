import { useEffect, useLayoutEffect, useRef } from 'react';
import { draw, type Scene, type Size } from '../stage';

/** Holds the canvas at the right size and hands every instant to the stage. */
export function Strip({ scene, show, onSize }: { scene: Scene; show: number; onSize: (size: Size) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ scene, show });
  latest.current = { scene, show };

  const paint = useRef(() => {
    const c = canvas.current;
    if (!c) return;
    const width = c.clientWidth;
    const height = c.clientHeight;
    const sharp = Math.min(3, devicePixelRatio || 1);
    const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)];
    if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    const g = c.getContext('2d')!;
    g.setTransform(sharp, 0, 0, sharp, 0, 0);
    draw(g, latest.current.scene, { width, height, down: height > width }, latest.current.show);
  });

  useLayoutEffect(() => {
    const c = canvas.current!;
    const measure = () => {
      onSize({ width: c.clientWidth, height: c.clientHeight, down: c.clientHeight > c.clientWidth });
      paint.current();
    };
    const watch = new ResizeObserver(measure);
    watch.observe(c);
    measure();
    // Names drawn before the typeface arrives would keep the wrong one.
    void document.fonts.load('800 30px "Big Shoulders Variable"').then(() => document.fonts.load('600 14px "Familjen Grotesk Variable"')).then(measure);
    return () => watch.disconnect();
  }, [onSize]);

  useEffect(() => paint.current(), [scene, show]);

  return <canvas ref={canvas} aria-hidden="true" />;
}
