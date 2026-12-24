/**
 * The last step of a build:
 *   1. draws each page into its HTML, so its words are there before any script runs
 *   2. collects the licences of everything that is shipped
 *   3. lists every file for the service worker, so the site works offline
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { PAGES } from '../src/app/pages';

const DIST = 'dist';
const HTML: Record<string, string> = { home: 'index.html', runs: 'runs/index.html', method: 'method/index.html', guide: 'guide/index.html', missing: '404.html' };

for (const [page, file] of Object.entries(HTML)) {
  const path = join(DIST, file);
  const html = readFileSync(path, 'utf8');
  const holder = `<div id="root" data-page="${page}"></div>`;
  if (!html.includes(holder)) throw new Error(`${file} has nowhere to draw the page.`);
  writeFileSync(path, html.replace(holder, () => holder.replace('</div>', `${renderToString(createElement(PAGES[page]!))}</div>`)));
}

const shipped = ['react', 'react-dom', 'scheduler', 'idb', '@fontsource-variable/big-shoulders', '@fontsource-variable/familjen-grotesk'];
writeFileSync(
  join(DIST, 'licences.txt'),
  shipped
    .map((name) => {
      const folder = join('node_modules', name);
      const { version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { version: string; license: string };
      const file = readdirSync(folder).find((f) => /^licen[cs]e/i.test(f))!;
      return `${name} ${version} (${license})\n\n${readFileSync(join(folder, file), 'utf8').trim()}`;
    })
    .join('\n\n\n----------------------------------------\n\n\n') + '\n',
);

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name).slice(DIST.length).replaceAll('\\', '/'))
  // Not needed to open a page, or fetched on request.
  .filter((f) => !/^\/(sw\.js|share\.png|samples\/)/.test(f) && !/vietnamese/.test(f))
  .sort();
const version = createHash('sha256');
for (const f of files) version.update(f).update(readFileSync(join(DIST, f)));
const paths = files.map((f) => f.replace(/index\.html$/, ''));
writeFileSync(
  join(DIST, 'sw.js'),
  readFileSync('src/offline/sw.js', 'utf8').replace('__VERSION__', version.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(paths, null, 2)),
);
console.log(`Drew ${Object.keys(HTML).length} pages. ${paths.length} files will work offline.`);
