import { useEffect, useRef, useState } from 'react';

/** Raise this when a stop is added, and people who finished the old tour are asked again. */
const VERSION = '1';
const KEY = 'trackr-tour';

export const STOPS = [
  { at: '.stage', title: 'The page is a timeline', text: 'Each streak is one run. A wide streak means the GPS leaves more doubt about when it crossed the line.' },
  { at: '.question', title: 'Ask about any two', text: 'Choose who is compared. The first is always blue and the second yellow. The rest wait in grey.' },
  { at: '.line', title: 'Move the line', text: 'Drag it to any point on the route. The strip is worked out again there, so you can see where time was won or lost.' },
  { at: '.answer', title: 'Sometimes nobody wins', text: 'If GPS error could explain the gap, Trackr says so, and tells you how big a gap would have been enough.' },
  { at: '#own', title: 'Race your own runs', text: 'Add files from your watch or phone. They stay on this device.' },
] as const;

const remember = (value: string) => {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Private windows may refuse. The tour is simply offered again.
  }
};
const seen = () => {
  try {
    return localStorage.getItem(KEY) === VERSION;
  } catch {
    return false;
  }
};

/** Offers a short tour once the race is over. It never covers the page or starts by itself. */
export function Tour({ ready }: { ready: boolean }) {
  const [stop, setStop] = useState<number | 'asking' | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const forced = () => new URLSearchParams(location.search).has('tour');

  useEffect(() => {
    if (!ready || stop !== null) return;
    if (forced()) setStop(0);
    if (forced() || seen()) return;
    const wait = setTimeout(() => setStop('asking'), 2500);
    return () => clearTimeout(wait);
  }, [ready]);

  useEffect(() => {
    if (typeof stop !== 'number') return;
    const target = document.querySelector<HTMLElement>(STOPS[stop]!.at);
    target?.classList.add('shown');
    target?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    card.current?.focus({ preventScroll: true });
    return () => target?.classList.remove('shown');
  }, [stop]);

  if (stop === null) return null;
  const end = () => {
    remember(VERSION);
    setStop(null);
  };
  if (stop === 'asking') {
    return (
      <aside className="tour" aria-label="Tour">
        <p>New here? The tour has {STOPS.length} short stops.</p>
        <p className="actions">
          <button type="button" className="main" onClick={() => setStop(0)}>
            Show me
          </button>
          <button type="button" onClick={end}>
            No thanks
          </button>
        </p>
      </aside>
    );
  }
  const { title, text } = STOPS[stop]!;
  const last = stop === STOPS.length - 1;
  return (
    <aside className="tour" aria-label="Tour" ref={card} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && end()}>
      <h2>{title}</h2>
      <p>{text}</p>
      <p className="actions">
        <button type="button" className="main" onClick={() => (last ? end() : setStop(stop + 1))}>
          {last ? 'Finish' : 'Next'}
        </button>
        {stop > 0 && (
          <button type="button" onClick={() => setStop(stop - 1)}>
            Back
          </button>
        )}
        {!last && (
          <button type="button" onClick={end}>
            End tour
          </button>
        )}
        <span>
          {stop + 1} of {STOPS.length}
        </span>
      </p>
    </aside>
  );
}
