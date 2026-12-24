/**
 * Serves dist with the same headers as the live site, read from vercel.json, so
 * that the browser tests run under the real security rules.
 *   node scripts/serve.mjs 4173 [host]
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const KINDS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.gpx': 'application/gpx+xml' };
const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8'));
const [port = '4173', host = '127.0.0.1'] = process.argv.slice(2);

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  for (const { source, headers: set } of headers) if (new RegExp(`^${source}$`).test(path)) for (const { key, value } of set) response.setHeader(key, value);
  let file = join('dist', normalize(path));
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith('/')) return response.writeHead(308, { location: `${path}/` }).end();
    file = join(file, 'index.html');
  }
  // Hosts such as Vercel answer for this page as "not found", even when asked for it by name.
  const found = existsSync(file) && path !== '/404.html';
  if (!found) file = 'dist/404.html';
  response.writeHead(found ? 200 : 404, { 'content-type': KINDS[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(Number(port), host, () => console.log(`http://${host}:${port}`));
