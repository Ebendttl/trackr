import { useEffect, useState } from 'react';
import { Footer, Header } from '../parts/Page';
import { FILES, STEPS } from './steps';

type Marks = Record<string, 'yes' | 'no'>;
const KEY = 'trackr-guide';

export function Guide() {
  const [marks, setMarks] = useState<Marks>({});
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    try {
      setMarks(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Marks);
    } catch {
      // Start afresh.
    }
  }, []);
  const mark = (id: string, as: 'yes' | 'no') => {
    const next = { ...marks, [id]: as };
    setMarks(next);
    setCopied(false);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // It still counts until the page is closed.
    }
  };
  const done = STEPS.filter((s) => marks[s.id]).length;
  const report = () =>
    ['Trackr test guide', navigator.userAgent, ...STEPS.map((s, i) => `${i + 1}. ${s.do} ${marks[s.id] === 'yes' ? 'Matches' : marks[s.id] === 'no' ? 'Doesn’t match' : 'Not tried'}`)].join('\n');

  return (
    <>
      <Header title="Test guide" />
      <main className="words">
        <section>
          <h2>Try it yourself</h2>
          <p className="lead">
            {STEPS.length} things to do, and what should happen. It takes about ten minutes. Your marks stay in this browser.
          </p>
          <ol className="steps">
            {STEPS.map((s) => (
              <li key={s.id} id={s.id}>
                <h3>{s.do}</h3>
                <p>{s.expect}</p>
                {s.files && (
                  <>
                    <p>These runs are made up, and placed in the middle of the Atlantic so that nobody takes them for real ones.</p>
                    <ul className="plain samples">
                      {FILES.map((f) => (
                        <li key={f.file}>
                          <a href={`/samples/${f.file}`} download>
                            {f.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <p className="actions">
                  {s.link && (
                    <a className="button" href={s.link.to} target="_blank" rel="noreferrer">
                      {s.link.name}
                    </a>
                  )}
                  <button type="button" aria-pressed={marks[s.id] === 'yes'} onClick={() => mark(s.id, 'yes')}>
                    Matches
                  </button>
                  <button type="button" aria-pressed={marks[s.id] === 'no'} onClick={() => mark(s.id, 'no')}>
                    Doesn’t
                  </button>
                </p>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2>
            {done} of {STEPS.length} tried
          </h2>
          <p className="actions">
            <button type="button" className="main" onClick={() => void navigator.clipboard.writeText(report()).then(() => setCopied(true))}>
              Copy my results
            </button>
          </p>
          <p role="status">{copied ? 'Copied. They include which browser you used, and nothing about your files.' : ''}</p>
        </section>
      </main>
      <Footer />
    </>
  );
}
