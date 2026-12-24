import { useCallback, useEffect, useRef, useState } from 'react';
import { namesFor } from '../names';
import { bringOver, findOldWorkouts, forgetOldWorkouts } from '../old';
import { AddFiles } from '../parts/AddFiles';
import { Footer, Header } from '../parts/Page';
import { download } from '../parts/Share';
import { list, type Listed, oldWorkouts, type OldWorkout, remove, removeEverything, rename } from '../store';
import { work } from '../work';
import type { Sorted } from '../worker';

interface Everything extends Sorted {
  recordings: Listed[];
  old: OldWorkout[];
}

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const kilometres = (metres: number) => (metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`);

export function Runs() {
  const [all, setAll] = useState<Everything | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<OldWorkout[]>([]);
  const [sure, setSure] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const sorted = await work('sort', null);
      const [recordings, old] = await Promise.all([list(), oldWorkouts()]);
      setAll({ ...sorted, recordings, old });
      const here = new Set(old.map((w) => w.id));
      setWaiting(findOldWorkouts(localStorage).filter((w) => !here.has(w.id)));
    } catch (error) {
      setProblem((error as Error).message);
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const names = namesFor(all?.recordings ?? []);
  const find = (id: string) => all!.recordings.find((r) => r.id === id);
  const save = async () => {
    const blob = await work('backup', null);
    download(new File([blob], `trackr-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }));
  };
  const empty = all && all.recordings.length === 0 && all.old.length === 0;

  return (
    <>
      <Header title="Your runs" />
      <main className="words">
        <section className="own">
          <h2>Add recordings</h2>
          <AddFiles onAdded={refresh} />
          <p>They are saved in this browser and nowhere else. If you clear this browser’s data they go too, so keep a backup of any you’d miss.</p>
        </section>

        {(!all || empty) && (
          <section>
            {problem && <p className="caution">{problem}</p>}
            {!all && !problem && <p role="status">Sorting your recordings into routes…</p>}
            {empty && (
              <>
                <h2>Nothing here yet</h2>
                <p>Many watch and running apps can export an activity as GPX, TCX or FIT.</p>
                <p>
                  To try it first, the <a href="/guide/#files">test guide has made-up files</a>.
                </p>
              </>
            )}
          </section>
        )}

        {all && all.groups.length > 0 && (
          <section>
            <h2>Routes</h2>
            {all.groups.map((group) => {
              const runs = group.ids.map(find).filter((r) => r !== undefined).sort((a, b) => a.began - b.began);
              const ready = runs.length > 1 || group.laps;
              return (
                <article key={group.ids[0]} className="route">
                  <h3>
                    {group.laps ? 'Loop' : 'Route'} of {kilometres(group.length)}
                  </h3>
                  {ready ? (
                    <a className="button main" href={`/?own=${group.ids[0]}`}>
                      {runs.length > 1 ? `Race these ${runs.length}` : 'Race the laps'}
                    </a>
                  ) : (
                    <p>Only one recording follows this route. Add another to race it.</p>
                  )}
                  <ul>
                    {runs.map((r) => (
                      <Row key={r.id} run={r} name={names.get(r.id)!} onChange={refresh} />
                    ))}
                  </ul>
                </article>
              );
            })}
          </section>
        )}

        {all && all.unusable.length > 0 && (
          <section>
            <h2>Can’t be raced</h2>
            <ul className="route">
              {all.unusable.map(({ id, why }) => {
                const run = find(id);
                return run && <Row key={id} run={run} name={names.get(id)!} why={why} onChange={refresh} />;
              })}
            </ul>
          </section>
        )}

        {(waiting.length > 0 || (all && all.old.length > 0)) && (
          <section>
            <h2>From the old Trackr</h2>
            {waiting.length > 0 && (
              <>
                <p>
                  This browser still holds {waiting.length} {waiting.length === 1 ? 'workout' : 'workouts'} from the old Trackr. You can bring {waiting.length === 1 ? 'it' : 'them'} over to keep as a list. They were typed in and have no recorded track, so they can’t race.
                </p>
                <p className="actions">
                  <button type="button" className="main" onClick={() => void bringOver(waiting).then(refresh)}>
                    Bring {waiting.length === 1 ? 'it' : 'them'} over
                  </button>
                </p>
              </>
            )}
            {all && all.old.length > 0 && (
              <div className="scroll">
                <table>
                  <caption>Workouts you typed in. They have no recorded track, so they can’t race.</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Kind</th>
                      <th scope="col">Distance</th>
                      <th scope="col">Time</th>
                      <th scope="col">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {all.old
                      .toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date))
                      .map((w) => (
                        <tr key={w.id}>
                          <td>{new Date(w.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                          <td>{w.type}</td>
                          <td>{w.kilometres} km</td>
                          <td>{w.minutes} min</td>
                          <td>{w.notes}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {all && !empty && (
          <section>
            <h2>Backup and delete</h2>
            <p>A backup is one file with every recording in it, including where each began and ended. Keep it to yourself. To restore it, add it like any other file.</p>
            <p className="actions">
              <button type="button" onClick={() => void save()}>
                Save a backup
              </button>
              {sure ? (
                <>
                  <button
                    type="button"
                    className="main"
                    onClick={() =>
                      void removeEverything()
                        .then(() => forgetOldWorkouts(localStorage))
                        .then(() => setSure(false))
                        .then(refresh)
                    }
                  >
                    Yes, delete everything
                  </button>
                  <button type="button" onClick={() => setSure(false)}>
                    Keep them
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setSure(true)}>
                  Delete everything…
                </button>
              )}
            </p>
            {sure && <p className="caution">This removes every recording and old workout from this browser. It can’t be undone.</p>}
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}

function Row({ run, name, why, onChange }: { run: Listed; name: string; why?: string; onChange: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), [editing]);
  if (editing) {
    return (
      <li>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void rename(run.id, input.current!.value)
              .then(() => setEditing(false))
              .then(onChange);
          }}
        >
          <input ref={input} aria-label={`New name for ${name}`} defaultValue={name} maxLength={24} />
          <button type="submit">Save name</button>
        </form>
      </li>
    );
  }
  return (
    <li>
      <span>
        <strong>{name}</strong>
        <span className="small">
          {run.simulated && 'Simulated. '}
          {day.format(run.began * 1000)}
          {why && ` ${why}`}
        </span>
      </span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`Rename ${name}`}>
        Rename
      </button>
      <button type="button" onClick={() => void remove([run.id]).then(onChange)} aria-label={`Remove ${name}`}>
        Remove
      </button>
    </li>
  );
}
