import { useCallback, useEffect, useState } from 'react';
import { DEMOS, type DemoName } from '../demo/races';
import { AddFiles } from '../parts/AddFiles';
import { Evidence } from '../parts/Evidence';
import { Footer, Header } from '../parts/Page';
import { RacePage } from '../parts/RacePage';
import { Tour } from '../parts/Tour';
import type { RaceView } from '../view';
import { demo, work } from '../work';
import type { Added } from '../worker';

const NAMES = Object.keys(DEMOS) as DemoName[];
type Wanted = { demo: DemoName } | { own: string };

/** Which race an address asks for: a demo, or one of the visitor's own routes. */
function wanted(): Wanted {
  // Pages are also drawn once while building, where there is no address.
  const asked = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const own = asked.get('own');
  if (own) return { own };
  return { demo: NAMES.find((n) => n === asked.get('race')) ?? 'three' };
}

export function Home() {
  const [want, setWant] = useState<Wanted>(wanted);
  const [view, setView] = useState<RaceView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const own = 'own' in want;

  useEffect(() => {
    const stop = new AbortController();
    setView(null);
    setProblem(null);
    const race = 'own' in want ? ownRace(want.own, stop.signal) : demo(want.demo, stop.signal);
    race.then(
      (v) => !stop.signal.aborted && setView(v),
      (error: Error) => !stop.signal.aborted && setProblem(error.message),
    );
    return () => stop.abort();
  }, [want]);

  const choose = (next: DemoName) => {
    setWant({ demo: next });
    history.replaceState(null, '', next === 'three' ? '/' : `/?race=${next}`);
  };
  const onFinish = useCallback(() => setFinished(true), []);

  const switcher = (
    <nav className="races" aria-label="Demo races">
      {NAMES.map((n) => (
        <button key={n} type="button" aria-pressed={!own && n === want.demo} onClick={() => choose(n)}>
          {n === 'three' ? 'Three runs' : 'Ten laps'}
        </button>
      ))}
    </nav>
  );

  return (
    <>
      <Header simulated={view ? view.simulated : !own} title="Did you really go faster, or was it GPS error?">
        {!own && switcher}
      </Header>
      <main className="race">
        {view ? (
          <RacePage key={own ? want.own : want.demo} view={view} title={own ? 'Your race' : DEMOS[want.demo].title} start={own ? firstPair(view) : DEMOS[want.demo]} onFinish={onFinish}>
            {!own && switcher}
          </RacePage>
        ) : (
          <>
            <div className="stage waiting" role="status">
              {problem ? (
                <>
                  <p>{problem}</p>
                  <a className="button" href={own ? '/runs/' : '/'}>
                    {own ? 'Back to your runs' : 'Try again'}
                  </a>
                </>
              ) : own ? (
                <>
                  <p className="huge">Working out your race</p>
                  <p>A marathon can take half a minute on a phone.</p>
                </>
              ) : (
                <p className="huge">Did you really go faster, or was it GPS error?</p>
              )}
            </div>
            {/* Holds the verdict's place, so nothing jumps when the race arrives. */}
            <div className="panel holding">
              <noscript>
                <p>
                  This browser has scripts turned off, and the race needs them. <a href="/method/">How it works</a> doesn’t.
                </p>
              </noscript>
            </div>
          </>
        )}
        <section id="own" className="own">
          <h2>{own ? 'Add more runs' : 'Race your own runs'}</h2>
          <p>Use several recordings of one route, or one recording of many laps. Trackr finds the ones that match and lines them up by distance.</p>
          <AddFiles onAdded={afterAdding} />
          <ul className="plain">
            <li>
              <strong>Files stay on this device.</strong> They are read here and saved in this browser. Nothing is uploaded.
            </li>
            <li>
              <strong>No map is loaded.</strong> Asking a map service for pictures would tell it where you ran.
            </li>
            <li>
              <strong>It works offline</strong> once this page has loaded.
            </li>
          </ul>
        </section>
        {!own && (
          <section className="proof">
            <h2>How often is it right?</h2>
            <Evidence />
            <p>
              <a href="/method/">How it works, and where it’s weak</a>
            </p>
          </section>
        )}
      </main>
      <Footer />
      {!own && <Tour ready={finished} />}
    </>
  );
}

async function ownRace(id: string, stop: AbortSignal): Promise<RaceView> {
  const { groups } = await work('sort', null, stop);
  const group = groups.find((g) => g.ids.includes(id));
  if (!group) throw new Error('That recording is no longer on this device.');
  return work('race', group.ids, stop);
}

/** The latest run against the fastest of the others, which is what most people want to know. */
function firstPair({ runs }: RaceView): { first: string; second: string } {
  const latest = runs.at(-1)!;
  const best = runs.slice(0, -1).reduce((a, b) => (b.middle.at(-1)! < a.middle.at(-1)! ? b : a));
  return { first: latest.name, second: best.name };
}

/** Goes straight to the race if the new files make exactly one, and otherwise to the list. */
async function afterAdding({ added, failed }: Added) {
  if (added.length === 0) return;
  const { groups } = await work('sort', null);
  const races = groups.filter((g) => (g.ids.length > 1 || g.laps) && g.ids.some((id) => added.includes(id)));
  if (failed.length > 0) return;
  location.href = races.length === 1 ? `/?own=${races[0]!.ids[0]}` : '/runs/';
}
