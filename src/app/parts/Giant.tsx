import { useLayoutEffect, useRef, useState } from 'react';
import { fitGiant, giantLines } from '../giant';
import type { Scene, Size } from '../stage';

/** The verdict, written across the strip. */
export function Giant({ scene, size, text }: { scene: Scene; size: Size; text: string }) {
  const element = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const lines = giantLines(scene, size, text);

  useLayoutEffect(() => {
    const measure = () => element.current && setNatural({ w: element.current.offsetWidth, h: element.current.offsetHeight });
    measure();
    void document.fonts.load('900 100px "Big Shoulders Variable"').then(measure);
  }, [text, lines.length]);

  const { x, y, sx, sy } = fitGiant(scene, size, natural ?? { w: 100, h: 100 }, lines.length);
  return (
    <div
      ref={element}
      className={scene.comparison.verdict.winner ? 'giant won' : 'giant'}
      aria-hidden="true"
      style={{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy}) translate(-50%, -50%)`, visibility: natural ? 'visible' : 'hidden' }}
    >
      {lines.map((line) => (
        <div key={line}>{line}</div>
      ))}
    </div>
  );
}
