/**
 * Keeps the whole site on this device, so it opens without a connection.
 * The build fills in the list and its version (scripts/finish-build.ts).
 *
 * A new version waits until every open page has closed. Until then pages keep
 * using the files they started with, so two versions never mix.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const MISSING = '/404.html';

self.addEventListener('install', (event) => {
  const fresh = (file) => new Request(file, { cache: 'reload' });
  event.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      await cache.addAll(FILES.filter((file) => file !== MISSING).map(fresh));
      // A host may answer for this one as "not found", which addAll would take as a failure of them all.
      await cache.put(MISSING, await fetch(fresh(MISSING)));
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== VERSION).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // Pages are kept by their path. What follows the question mark is read by the page itself.
  const page = request.mode === 'navigate' ? url.pathname.replace(/([^/])$/, '$1/') : url.pathname;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const kept = await cache.match(page);
      if (kept) return kept;
      try {
        return await fetch(request);
      } catch (error) {
        const missing = request.mode === 'navigate' && (await cache.match(MISSING));
        if (missing) return missing;
        throw error;
      }
    }),
  );
});
