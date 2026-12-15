/* Lille Gangetabell — service worker. App shell, cache-first.
   KJØRELEIGE: Any asset change → bump VERSION (og halde den i tråd med
   js/version.js: cache-taggen er v<versjon>-<build>). */
const APP_VERSION = '1.0.0';
const BUILD = '2';
const CACHE = 'gangetabell-v' + APP_VERSION + '-' + BUILD;

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/main.js',
  './js/ui.js',
  './js/store.js',
  './js/tasks.js',
  './js/scoring.js',
  './js/rng.js',
  './js/leaderboard.js',
  './js/version.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // allSettled: eitt dårleg URL-tomlar ikkje heile cache-et (atomisk engangsliste er forbudt).
    await Promise.allSettled(ASSETS.map(u => cache.add(new Request(u, { cache: 'reload' }))));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k !== CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const treff = await caches.match(req); // EKSAKT match — versjonerte URL-ar skal svare
    if (treff) {
      // serverrevalidering i bakgrunnen (pr. ressurs, roleg)
      e.waitUntil(fetch(req, { cache: 'reload' }).then(async (r) => {
        if (r && r.ok && r.type === 'basic') {
          const c = await caches.open(CACHE);
          await c.put(req, r.clone());
        }
      }).catch(() => { /* offline — den cache-a kopien held fram */ }));
      return treff;
    }
    if (req.mode === 'navigate') {
      return await caches.match('./', { ignoreSearch: true })
        || await caches.match('./index.html', { ignoreSearch: true })
        || await fetch(req);
    }
    return fetch(req);
  })());
});
