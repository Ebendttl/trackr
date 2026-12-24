import { GIANT, fitGiant, giantLines } from './giant';
import { COLOURS } from './colours';
import { draw, type Scene, SHOW, type Size } from './stage';
import type { RaceView } from './view';
import { wordsFor } from './words';

/** Road this close to where a recording began or ended is left out of a shared picture. */
const HIDE = 250;
/** Each hidden circle is pushed off centre by up to this much, or its middle would give the place away. */
const PUSH = 90;

/**
 * The parts of the route that are safe to show, as separate pieces of road.
 * People mostly start and stop at home or at work.
 */
export function roadToShow(view: RaceView, hideEnds: boolean): [number, number][][] {
  const points = Array.from({ length: view.lines }, (_, i): [number, number] => [view.road[i * 4]!, view.road[i * 4 + 1]!]);
  if (!hideEnds) return [points];
  const ends: [number, number][] = [points[0]!, points.at(-1)!];
  for (let i = 0; i < view.ends.length; i += 2) ends.push([view.ends[i]!, view.ends[i + 1]!]);
  const circles = ends.map(([x, y]) => {
    // Always the same push for the same neighbourhood, so sharing twice reveals nothing new.
    const mix = Math.sin(Math.round(x / 50) * 12.9898 + Math.round(y / 50) * 78.233) * 43758.5453;
    const turn = (mix - Math.floor(mix)) * 2 * Math.PI;
    return [x + Math.cos(turn) * PUSH, y + Math.sin(turn) * PUSH] as const;
  });
  const pieces: [number, number][][] = [];
  let piece: [number, number][] = [];
  for (const p of points) {
    if (circles.some(([x, y]) => Math.hypot(p[0] - x, p[1] - y) < HIDE)) {
      if (piece.length > 1) pieces.push(piece);
      piece = [];
    } else piece.push(p);
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

export interface Card {
  route: 'none' | 'ends hidden' | 'whole';
}

const HEAD = '"Big Shoulders Variable", system-ui, sans-serif';
const TEXT = '"Familjen Grotesk Variable", system-ui, sans-serif';
const WIDE = 540;
const TALL = 675;

/** Draws the picture people share: the strip, the verdict in words, and the route only if they ask. */
export async function drawCard(canvas: HTMLCanvasElement, scene: Scene, { route }: Card): Promise<void> {
  await Promise.all([document.fonts.load(`900 100px ${HEAD}`), document.fonts.load(`600 16px ${TEXT}`)]);
  const sharp = 2;
  canvas.width = WIDE * sharp;
  canvas.height = TALL * sharp;
  const g = canvas.getContext('2d')!;
  const words = wordsFor(scene.comparison);
  const at = (x: number, y: number) => g.setTransform(sharp, 0, 0, sharp, x * sharp, y * sharp);

  const pieces = route === 'none' ? [] : roadToShow(scene.view, route !== 'whole');
  const room = pieces.length ? WIDE - 52 - 150 : WIDE - 52;
  /** Writes the verdict from here down, or only measures it. Says where it ends. */
  const write = (from: number, show: boolean) => {
    g.font = `800 36px ${HEAD}`;
    const y = wrap(g, words.headline, 26, from, room, 37, show);
    g.font = `500 17px ${TEXT}`;
    return wrap(g, [words.range, words.odds, words.needed].filter(Boolean).join(' '), 26, y - 8, room, 23, show);
  };
  at(0, 0);
  const top = 58;
  // The words take what they need, and the strip has all the rest.
  const wanted = Math.max(write(0, false), pieces.length ? 120 : 0);
  const size: Size = { width: WIDE, height: Math.max(300, TALL - top - 46 - wanted - 40), down: false };
  at(0, top);
  g.save();
  g.beginPath();
  g.rect(0, 0, size.width, size.height);
  g.clip();
  draw(g, scene, size, SHOW);
  drawGiant(g, scene, size, words.giant);
  g.restore();

  at(0, 0);
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = COLOURS.page;
  g.fillRect(0, 0, WIDE, TALL);
  g.globalCompositeOperation = 'source-over';

  g.fillStyle = COLOURS.dark;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = `900 32px ${HEAD}`;
  g.fillText('Trackr', 26, 40);
  if (scene.view.simulated) {
    g.font = `700 16px ${TEXT}`;
    const wide = g.measureText('Simulated race').width;
    g.strokeStyle = COLOURS.dark;
    g.lineWidth = 2.5;
    g.strokeRect(WIDE - 26 - wide - 18, 17, wide + 18, 28);
    g.fillText('Simulated race', WIDE - 26 - wide - 9, 36.5);
  }

  write(top + size.height + 46, true);
  if (pieces.length) drawRoute(g, pieces, WIDE - 26 - 130, top + size.height + 22, 130);
  g.font = `600 15px ${TEXT}`;
  g.fillStyle = '#4d5464';
  g.fillText('Worked out from GPS. Not a photograph.', 26, TALL - 22);
}

function drawGiant(g: CanvasRenderingContext2D, scene: Scene, size: Size, text: string): void {
  const lines = giantLines(scene, size, text);
  g.save();
  g.font = `900 ${GIANT.size}px ${HEAD}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const w = Math.max(...lines.map((l) => g.measureText(l).width));
  const { x, y, sx, sy } = fitGiant(scene, size, { w, h: lines.length * GIANT.line }, lines.length);
  g.translate(x, y);
  g.scale(sx, sy);
  g.lineJoin = 'round';
  g.fillStyle = COLOURS.dark;
  lines.forEach((line, i) => {
    // Capitals and figures stand 80 high at this size, so this centres them in their line.
    const base = (i - (lines.length - 1) / 2) * GIANT.line + 40;
    if (scene.comparison.verdict.winner) {
      g.strokeStyle = COLOURS.page;
      g.lineWidth = 9;
      g.strokeText(line, 0, base);
    }
    g.fillText(line, 0, base);
  });
  g.restore();
}

function drawRoute(g: CanvasRenderingContext2D, pieces: readonly [number, number][][], left: number, top: number, side: number): void {
  const all = pieces.flat();
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const scale = (side - 10) / Math.max(x1 - x0, y1 - y0, 1);
  g.strokeStyle = '#9aa2b1';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const piece of pieces) {
    g.beginPath();
    piece.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](left + side / 2 + (x - (x0 + x1) / 2) * scale, top + side / 2 - (y - (y0 + y1) / 2) * scale));
    g.stroke();
  }
}

/** Writes text over as many lines as it needs, and says where the next would go. */
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, room: number, step: number, show: boolean): number {
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (g.measureText(longer).width > room && line) {
      if (show) g.fillText(line, x, y);
      y += step;
      line = word;
    } else line = longer;
  }
  if (show) g.fillText(line, x, y);
  return y + step;
}
