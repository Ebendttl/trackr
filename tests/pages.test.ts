import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EXAM } from '../src/app/exam';
import { PAGES } from '../src/app/pages';
import { FILES } from '../src/app/pages/steps';
import { DRAWS } from '../src/app/view';
import { FileError, readFile } from '../src/import/read';

const page = (name: string) =>
  renderToString(createElement(PAGES[name]!))
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('the numbers on the pages', () => {
  const exam = readFileSync('docs/results/exam-3.txt', 'utf8');
  const line = (start: string) => exam.split('\n').find((l) => l.replace(/^(pass|FAIL)\s+/, '').startsWith(start)) ?? '';
  const figures = (start: string) => [...line(start).slice(line(start).indexOf(start) + start.length).matchAll(/\d+(\.\d+)?/g)].map((m) => Number(m[0]));

  it('are exam 3’s', () => {
    expect(figures('Equal runs given a winner').slice(0, 2)).toEqual([EXAM.equal.trackr, EXAM.equal.pairs]);
    expect(figures('equal runs: Trackr names a winner')).toEqual([EXAM.equal.trackr, EXAM.equal.simple]);
    expect(figures('all real gaps').slice(-2)).toEqual([EXAM.real.simpleWrong, EXAM.real.pairs]);
    expect(figures('too close to call, of all real gaps:')[0]).toBe(EXAM.real.tooClose);
    expect(figures('90% ranges, separate recordings')[0]).toBe(EXAM.ranges.separate);
    expect(figures('90% ranges, laps')[0]).toBe(EXAM.ranges.laps);
    expect(figures('Gaps of 10 s or more named right')[0]).toBe(EXAM.far.named);
    expect(figures('Stated gap under 2 s, wrong or equal').slice(0, 2)).toEqual([EXAM.small.wrong, EXAM.small.of]);
    expect(figures('Races refused or miscounted')[1]).toBe(EXAM.races);
    const odds = exam.slice(exam.indexOf('STATED ODDS'), exam.indexOf('EACH CONDITION')).matchAll(/% +(\d+\.\d)% +(\d+\.\d)%/g);
    expect([...odds].map((m) => ({ said: Number(m[1]), happened: Number(m[2]) }))).toEqual(EXAM.odds);
  });

  it('use as many draws as the exam did', () => {
    expect(page('method')).toContain(`Reads each recording ${DRAWS} ways`);
  });

  it('show how often it is too close to call wherever they show wrong winners, and say all of it is simulated', () => {
    for (const name of ['home', 'method']) {
      const words = page(name);
      expect(words).toContain(`${EXAM.real.trackrWrong} in ${EXAM.real.pairs.toLocaleString('en-GB')}`);
      expect(words).toContain(`${EXAM.real.tooClose}%`);
      expect(words).toContain('No real laps have been checked yet');
      expect(words).toContain('names a winner whenever two recorded times differ at all');
    }
  });
});

describe('made-up races', () => {
  it.each(FILES.filter((f) => f.file !== 'broken.gpx').map((f) => f.file))('%s says it is simulated, inside the file', (file) => {
    const read = readFile(file, readFileSync(`public/samples/${file}`));
    expect(read.simulated).toBe(true);
    // Far out in the Atlantic, where nobody runs.
    expect(read.fixes.every((f) => Math.abs(f.lat - 1.5) < 0.1 && Math.abs(f.lon + 28) < 0.1)).toBe(true);
  });

  it('the broken file is refused with a reason', () => {
    expect(() => readFile('broken.gpx', readFileSync('public/samples/broken.gpx'))).toThrow(FileError);
  });

  it('are the only recordings in the repo', () => {
    const found = readdirSync('.', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(gpx|tcx|fit)(\.gz)?$/i.test(f) && !/^(node_modules|dist|out)\//.test(f));
    expect(found.sort()).toEqual(FILES.map((f) => `public/samples/${f.file}`).sort());
  });
});

describe('the source', () => {
  const files = [...readdirSync('src', { recursive: true, encoding: 'utf8' }).map((f) => `src/${f}`), 'index.html', '404.html', 'runs/index.html', 'method/index.html', 'guide/index.html'].filter((f) => /\.(tsx?|js|css|html)$/.test(f));

  it('names no address that a page could send anything to', () => {
    // Links people can follow, and the site's own address for previews. Neither is contacted by the page.
    const known = /^https:\/\/(trackrie\.vercel\.app|en\.wikipedia\.org|akinseinde\.tech)(\/|$)|^http:\/\/www\.w3\.org/;
    const others = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/https?:\/\/[^\s'"`<>)]+/g)].map((m) => m[0]).filter((u) => !known.test(u)));
    expect(others).toEqual([]);
  });

  it('never calls the strip a photograph', () => {
    for (const name of Object.keys(PAGES)) expect(page(name)).not.toMatch(/(this|the|our|your) (photo|photograph)\b/i);
  });
});
