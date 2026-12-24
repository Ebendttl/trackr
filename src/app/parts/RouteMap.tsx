import { type PointerEvent, useMemo, useRef } from 'react';
import { type RaceView, roadAt } from '../view';

/** The whole route, small, with the line on it. The line can be dragged along the road. */
export function RouteMap({ view, distance, onMove }: { view: RaceView; distance: number; onMove: (distance: number) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const { box, path, unit } = useMemo(() => {
    const xs = Array.from({ length: view.lines }, (_, i) => view.road[i * 4]!);
    const ys = Array.from({ length: view.lines }, (_, i) => -view.road[i * 4 + 1]!);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const size = Math.max(right - left, bottom - top);
    const edge = size * 0.13;
    return {
      unit: size / 100,
      box: `${left - edge} ${top - edge} ${right - left + 2 * edge} ${bottom - top + 2 * edge}`,
      path: `M${xs.map((x, i) => `${x.toFixed(1)} ${ys[i]!.toFixed(1)}`).join('L')}`,
    };
  }, [view]);
  const [x, y, dx, dy] = roadAt(view, distance);
  const long = unit * 11;

  const follow = (e: PointerEvent<SVGSVGElement>) => {
    if (e.type === 'pointermove' && !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    let best = distance;
    let nearest = Infinity;
    for (let i = 0; i < view.lines; i++) {
      const s = (view.length * i) / (view.lines - 1);
      const away = Math.hypot(view.road[i * 4]! - p.x, -view.road[i * 4 + 1]! - p.y);
      // Where the route passes a place twice, stay with the pass the line is on.
      const score = away + (Math.abs(s - distance) / view.length) * unit * 12;
      if (score < nearest) [nearest, best] = [score, s];
    }
    onMove(best);
  };

  return (
    <svg ref={svg} className="map" viewBox={box} aria-hidden="true" onPointerDown={follow} onPointerMove={follow}>
      <path d={path} fill="none" stroke="#c6cbd6" strokeWidth={unit * 5} strokeLinejoin="round" />
      <line x1={x - dy * long} y1={-(y + dx * long)} x2={x + dy * long} y2={-(y - dx * long)} stroke="#10131c" strokeWidth={unit * 5.5} />
    </svg>
  );
}
