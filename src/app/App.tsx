import { useEffect, useState } from 'react';
import { DEMOS, type DemoName } from './demo/races';
import { RacePage } from './RacePage';
import type { RaceView } from './view';
import type { Answer, Ask } from './worker';

const NAMES = Object.keys(DEMOS) as DemoName[];

/** Which race an address asks for, so a link can open either one. */
function wanted(): DemoName {
  const asked = new URLSearchParams(location.search).get('race');
  return NAMES.find((n) => n === asked) ?? 'three';
}

export function App() {
  const [name, setName] = useState<DemoName>(wanted);
  const [views, setViews] = useState<Partial<Record<DemoName, RaceView>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const view = views[name];

  useEffect(() => {
    if (view) return;
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.ok) setViews((all) => ({ ...all, [name]: data.view }));
      else setProblem(data.why);
    };
    worker.onerror = () => setProblem('The race couldn’t be worked out in this browser.');
    worker.postMessage({ demo: name } satisfies Ask);
    return () => worker.terminate();
  }, [name, view]);

  const choose = (next: DemoName) => {
    setName(next);
    setProblem(null);
    history.replaceState(null, '', next === 'three' ? location.pathname : `?race=${next}`);
  };

  return (
    <div className="app">
      <header className="top">
        <span className="logo">Trackr</span>
        {/* Every race here is made up. The label comes from the race itself. */}
        {(!view || view.simulated) && <span className="tag">Simulated race</span>}
        <nav className="races" aria-label="Choose a race">
          {NAMES.map((n) => (
            <button key={n} type="button" aria-pressed={n === name} onClick={() => choose(n)}>
              {n === 'three' ? 'Three runs' : 'Ten laps'}
            </button>
          ))}
        </nav>
      </header>
      {view ? (
        <RacePage key={name} view={view} title={DEMOS[name].title} start={DEMOS[name]} />
      ) : (
        <main className="waiting" role="status">
          {problem ?? 'Working out the race…'}
        </main>
      )}
    </div>
  );
}
