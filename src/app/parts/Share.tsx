import { useEffect, useRef, useState } from 'react';
import { type Card, drawCard, roadToShow } from '../share';
import type { Scene } from '../stage';
import { wordsFor } from '../words';

/** Makes a picture of the strip to send to someone. It is drawn on this device and goes only where its owner sends it. */
export function Share({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [route, setRoute] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [said, setSaid] = useState('');
  const card: Card = { route: !route ? 'none' : hidden ? 'ends hidden' : 'whole' };
  const nothingLeft = card.route === 'ends hidden' && roadToShow(scene.view, true).length === 0;
  const words = wordsFor(scene.comparison);

  useEffect(() => dialog.current!.showModal(), []);
  useEffect(() => void drawCard(canvas.current!, scene, card), [scene, card.route]);

  const picture = async () => {
    const blob = await new Promise<Blob | null>((done) => canvas.current!.toBlob(done, 'image/png'));
    return new File([blob!], 'trackr.png', { type: 'image/png' });
  };
  const save = async () => {
    download(await picture());
    setSaid('Saved.');
  };
  const send = async () => {
    try {
      await navigator.share({ files: [await picture()], text: words.headline });
    } catch (error) {
      if ((error as DOMException).name !== 'AbortError') setSaid('This browser couldn’t share it. Save the picture instead.');
    }
  };
  const canSend = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'trackr.png', { type: 'image/png' })] });

  return (
    <dialog ref={dialog} className="share" aria-labelledby="share-title" onClose={onClose}>
      <canvas ref={canvas} role="img" aria-label={`Picture to share: ${words.headline}`} />
      <div>
        <h2 id="share-title">Share this strip</h2>
        <p>The picture shows the names, times and verdict. The route is left out unless you add it.</p>
        <label className="tick">
          <input type="checkbox" checked={route} onChange={(e) => setRoute(e.target.checked)} />
          Add the shape of the route
        </label>
        <label className="tick">
          <input type="checkbox" checked={hidden} disabled={!route} onChange={(e) => setHidden(e.target.checked)} />
          Hide the road near each start and end
        </label>
        {nothingLeft && <p className="caution">The whole route is close to a start or an end, so none of it is shown.</p>}
        {route && !hidden && <p className="caution">This shows where you set off and stopped. Someone who knows the area could find your door.</p>}
        <p className="actions">
          {canSend && (
            <button type="button" className="main" onClick={send}>
              Share…
            </button>
          )}
          <button type="button" className={canSend ? '' : 'main'} onClick={save}>
            Save picture
          </button>
          <button type="button" onClick={() => dialog.current!.close()}>
            Close
          </button>
        </p>
        <p role="status">{said}</p>
      </div>
    </dialog>
  );
}

export function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
