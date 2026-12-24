import { type ReactNode, useEffect, useRef, useState } from 'react';
import { clock } from '../words';

/** The top of every page. */
export function Header({ simulated = false, title, children }: { simulated?: boolean; title?: string; children?: ReactNode }) {
  return (
    <header className="top">
      <a className="logo" href="/">
        Trackr
      </a>
      {simulated && <span className="tag">Simulated race</span>}
      {title && <h1 className="tagline">{title}</h1>}
      {children}
      <a className="mine" href={title === 'Your runs' ? '/' : '/runs/'}>
        {title === 'Your runs' ? 'The race' : 'Your runs'}
      </a>
    </header>
  );
}

const PAGES = [
  ['/', 'The race'],
  ['/runs/', 'Your runs'],
  ['/method/', 'How it works'],
  ['/guide/', 'Test guide'],
] as const;

/**
 * The end of every page is a finish line. Reaching it stops the clock that
 * started when the page opened, and the time is set down as a streak.
 */
export function Footer() {
  const line = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState<number | null>(null);
  useEffect(() => {
    const watch = new IntersectionObserver(([seen]) => {
      if (!seen!.isIntersecting) return;
      setTime(performance.now() / 1000);
      watch.disconnect();
    }, { threshold: 0.6 });
    watch.observe(line.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <footer>
      <div ref={line} className={time === null ? 'finish' : 'finish crossed'}>
        <span className="streak" aria-hidden="true" />
        <p>
          {time === null ? (
            'This line is the end of the page.'
          ) : (
            <>
              <strong>{clock(time)}</strong> You reached the end of the page. No GPS was involved, so we’re sure.
            </>
          )}
        </p>
      </div>
      <div className="last">
        <nav aria-label="All pages">
          {PAGES.map(([to, name]) => (
            <a key={to} href={to}>
              {name}
            </a>
          ))}
        </nav>
        <p>Your files stay on this device. There are no accounts, no adverts and no tracking.</p>
        <p>
          Made by <a href="https://akinseinde.tech">Ebenezer Akinseinde</a>. The original Trackr was made with Fakolujo Micheal Ayomide.
        </p>
      </div>
    </footer>
  );
}
