import { useEffect, useRef, useState } from 'react';
import { work } from '../work';
import type { Added } from '../worker';

/** Takes files by button or by dropping them anywhere on the page, and hands them to the worker. */
export function AddFiles({ onAdded }: { onAdded: (result: Added) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<Added | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (files: File[]) => {
    if (files.length === 0 || busy) return;
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      const done = await work('add', files);
      setResult(done);
      // Ask the browser not to clear them when space runs short. It may say no.
      if (done.added.length) void navigator.storage?.persist?.();
      onAdded(done);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const latest = useRef(add);
  latest.current = add;

  useEffect(() => {
    const files = (e: globalThis.DragEvent) => e.dataTransfer?.types.includes('Files');
    const hover = (e: globalThis.DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(e.type !== 'dragleave' || e.relatedTarget !== null);
    };
    const drop = (e: globalThis.DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      void latest.current([...e.dataTransfer!.files]);
    };
    addEventListener('dragover', hover);
    addEventListener('dragleave', hover);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragover', hover);
      removeEventListener('dragleave', hover);
      removeEventListener('drop', drop);
    };
  }, []);

  return (
    <div className={over ? 'add over' : 'add'}>
      <input
        ref={input}
        id="files"
        type="file"
        multiple
        className="unseen"
        onChange={(e) => {
          const files = [...e.target.files!];
          e.target.value = '';
          void add(files);
        }}
      />
      <label htmlFor="files" className="button main" aria-disabled={busy}>
        {busy ? 'Reading…' : 'Choose files'}
      </label>
      <p>{over ? 'Let go to add them.' : 'Or drop them anywhere on this page. GPX, TCX and FIT files work, up to 40 MB each.'}</p>
      <div role="status">
        {problem && <p className="caution">{problem}</p>}
        {result && <Outcome {...result} />}
      </div>
    </div>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function Outcome({ added, same, failed }: Added) {
  return (
    <>
      {added.length > 0 && <p>Added {count(added.length, 'recording')}.</p>}
      {same.length > 0 && <p>{same.length === 1 ? `${same[0]} was here already.` : `${same.length} files were here already.`}</p>}
      {failed.length > 0 && (
        <>
          <p>{count(failed.length, 'file')} couldn’t be used:</p>
          <ul className="failed">
            {failed.map((f) => (
              <li key={f.file} className="caution">
                {f.why}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
