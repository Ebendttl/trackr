import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Giant } from './Giant';
import { RouteMap } from './RouteMap';
import { Share } from './Share';
import { RACE, type Scene, SHOW, type Size, spanFor } from '../stage';
import { Strip } from './Strip';
import { compare, type RaceView, type RunView } from '../view';
import { clock, shortWords, wordsFor } from '../words';

interface Props {
  view: RaceView;
  title: string;
  /** Which two are compared first, by name. */
  start: { first: string; second: string };
  /** The way to the other demo race, on screens with no room for it in the header. */
  children?: ReactNode;
  onFinish?: () => void;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Lets a link, a screenshot or the film stop the show at one instant: ?at=10.5 */
const heldAt = () => {
  const at = Number.parseFloat(new URLSearchParams(location.search).get('at') ?? '');
  return Number.isFinite(at) ? Math.min(SHOW, Math.max(0, at)) : null;
};

export function RacePage({ view, title, start, children, onFinish }: Props) {
  const find = (name: string, otherwise: number) => Math.max(0, view.runs.findIndex((r) => r.name === name)) || otherwise;
  const [firstAt, setFirst] = useState(() => find(start.first, 0));
  const [secondAt, setSecond] = useState(() => find(start.second, 0));
  const [distance, setDistance] = useState(view.length);
  const [show, setShow] = useState(() => heldAt() ?? (calm() ? SHOW : 0));
  const [playing, setPlaying] = useState(() => heldAt() === null && !calm());
  const [size, setSize] = useState<Size | null>(null);

  const first = view.runs[firstAt]!;
  const second = view.runs[secondAt]!;
  const comparison = useMemo(() => compare(view, first, second, distance), [view, first, second, distance]);
  const span = useMemo(
    () => spanFor(view, Array.from({ length: 20 }, (_, i) => compare(view, first, second, (view.length * (i + 1)) / 20))),
    [view, first, second],
  );
  const scene: Scene = useMemo(
    () => ({ view, comparison, span, others: view.runs.filter((r) => r !== first && r !== second) }),
    [view, comparison, span, first, second],
  );
  const words = wordsFor(comparison);
  const done = show >= SHOW;
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (done) onFinish?.();
  }, [done]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let before = performance.now();
    const tick = (now: number) => {
      // A tab left in the background picks up where it was.
      const step = Math.min(0.1, (now - before) / 1000);
      before = now;
      setShow((s) => {
        if (s + step >= SHOW) setPlaying(false);
        return Math.min(SHOW, s + step);
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const finish = useCallback(() => {
    setPlaying(false);
    setShow(SHOW);
  }, []);
  const again = () => {
    setDistance(view.length);
    setShow(0);
    setPlaying(true);
  };
  /** Moving the line only makes sense on the finished strip. */
  const moveLine = useCallback(
    (to: number) => {
      finish();
      setDistance(Math.min(view.length, Math.max(view.length * 0.05, to)));
    },
    [finish, view.length],
  );
  const pick = (which: 'first' | 'second', index: number) => {
    // Asking for the run already in the other place swaps the two.
    if (which === 'first') {
      if (index === secondAt) setSecond(firstAt);
      setFirst(index);
    } else {
      if (index === firstAt) setFirst(secondAt);
      setSecond(index);
    }
  };

  const atFinish = comparison.finish;
  const metres = Math.round(distance).toLocaleString('en-GB');

  return (
    <>
      <section className="stage" aria-label="The strip">
        <Strip scene={scene} show={show} onSize={setSize} />
        {size && done && <Giant scene={scene} size={size} text={words.giant} />}
      </section>

      <section className="panel" aria-label="The verdict">
        <div className="line">
          <RouteMap view={view} distance={distance} onMove={moveLine} />
          <div>
            <label htmlFor="line">{atFinish ? `At the finish, ${metres} m` : `At ${metres} m of ${Math.round(view.length).toLocaleString('en-GB')}`}</label>
            <input
              id="line"
              type="range"
              min={Math.ceil(view.length * 0.05)}
              max={view.length}
              step="any"
              value={distance}
              aria-valuetext={`${atFinish ? 'The finish, ' : ''}${metres} metres. ${words.headline}`}
              onChange={(e) => moveLine(e.target.valueAsNumber)}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -100, PageUp: 100 }[e.key];
                if (by === undefined) return;
                e.preventDefault();
                moveLine(distance + by);
              }}
            />
            <p className="hint">Drag the line to see who was ahead there.</p>
          </div>
        </div>

        <div className="answer">
          <p className="question">
            Did <RunChoice label="Blue run" tone="first" runs={view.runs} value={firstAt} onPick={(i) => pick('first', i)} /> beat{' '}
            <RunChoice label="Yellow run" tone="second" runs={view.runs} value={secondAt} onPick={(i) => pick('second', i)} />?
          </p>
          {done ? (
            <div aria-live="polite">
                <h2>{words.headline}</h2>
                {words.needed && <p className="needed">{words.needed}</p>}
                <p>
                  {words.range} {words.odds}
                </p>
                {words.colours && <p>{words.colours}</p>}
                {words.cautions.map((c) => (
                  <p key={c} className="caution">
                    {c}
                  </p>
                ))}
            </div>
          ) : (
            <Caption show={show} title={title} count={view.runs.length} length={view.length} />
          )}
        </div>

        <p className="actions">
          {done ? (
            <>
              <button type="button" onClick={again}>
                Race again
              </button>
              <button type="button" onClick={() => setSharing(true)}>
                Share
              </button>
            </>
          ) : (
            <button type="button" onClick={finish}>
              Skip to the finish
            </button>
          )}
        </p>

        <div className="rivals">
          {done && <Rivals view={view} first={first} second={second} distance={distance} onPick={(i) => pick('second', i)} />}
          {children}
        </div>
      </section>

      <section className="reading" id="reading">
        <h2>How to read the strip</h2>
        <p>
          A photo-finish camera looks only at the line, and lays each instant beside the one before. So {size?.down ? 'down' : 'across'} the page is time, not distance. Each thin line here is one instant. The thicker it is, the likelier that run crossed then.
        </p>
        <p>
          Where blue and yellow mix to green, either run could have been there. Trackr works this out from GPS. It isn’t a photograph.
        </p>
        {view.leftOut.length > 0 && (
          <div className="caution">
            <p>Left out of this race:</p>
            <ul>
              {view.leftOut.map((l) => (
                <li key={l.name}>
                  {l.name}. {l.why}
                </li>
              ))}
            </ul>
          </div>
        )}
        <StripTable view={view} first={first} distance={distance} />
      </section>
      {sharing && <Share scene={scene} onClose={() => setSharing(false)} />}
    </>
  );
}

function RunChoice({ label, tone, runs, value, onPick }: { label: string; tone: string; runs: RunView[]; value: number; onPick: (index: number) => void }) {
  return (
    <select className={`choice ${tone}`} aria-label={label} value={value} onChange={(e) => onPick(Number(e.target.value))}>
      {runs.map((r, i) => (
        <option key={r.id} value={i}>
          {r.name}
        </option>
      ))}
    </select>
  );
}

/** What the show is doing, said while it happens. */
function Caption({ show, title, count, length }: { show: number; title: string; count: number; length: number }) {
  const metres = `${Math.round(length).toLocaleString('en-GB')} m`;
  const [big, small] =
    show < RACE * 0.4
      ? ['Did you really go faster?', `Or was it GPS error? ${title}, all started together. ${metres} to the line.`]
      : show < RACE - 2.2
        ? [title, `All ${count} started together. ${metres} to the line.`]
        : show < RACE
          ? ['Now look only at the line', 'The road straightens. Each runner’s place is now how many seconds they are from it.']
          : ['Now the page is time', 'Each instant at the line is laid beside the last, the way a photo-finish camera does it.'];
  return (
    <>
      <h2>{big}</h2>
      <p>{small}</p>
    </>
  );
}

/** Everyone else against the blue run. Choosing one brings its colour in. */
function Rivals({ view, first, second, distance, onPick }: { view: RaceView; first: RunView; second: RunView; distance: number; onPick: (index: number) => void }) {
  const list = useMemo(
    () => view.runs.map((run, index) => ({ run, index, says: run === first ? null : shortWords(compare(view, first, run, distance)) })),
    [view, first, distance],
  );
  return (
    <>
      <h3>{first.name} against</h3>
      <ul>
        {list.map(
          ({ run, index, says }) =>
            says && (
              <li key={run.id}>
                <button type="button" aria-pressed={run === second} onClick={() => onPick(index)}>
                  <span>{run.name}</span>
                  <span>{says}</span>
                </button>
              </li>
            ),
        )}
      </ul>
    </>
  );
}

function StripTable({ view, first, distance }: { view: RaceView; first: RunView; distance: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>See the strip as a table</summary>
      {open && (
        <div className="scroll">
          <table>
            <caption>
              Times at {Math.round(distance).toLocaleString('en-GB')} m, and each run against {first.name}
            </caption>
            <thead>
              <tr>
                <th scope="col">Run</th>
                <th scope="col">Time</th>
                <th scope="col">Most likely between</th>
                <th scope="col">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {view.runs.map((run) => {
                const c = compare(view, first, run, distance);
                return (
                  <tr key={run.id}>
                    <th scope="row">{run.name}</th>
                    <td>{clock(c.times[1].mid)}</td>
                    <td>
                      {clock(c.times[1].low)} and {clock(c.times[1].high)}
                    </td>
                    <td>{run === first ? 'The run being asked about' : wordsFor(c).headline}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
