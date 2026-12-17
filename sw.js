/* xtab — service worker. App shell, cache-first.
   KJØRELEIGE: Any asset change → bump VERSION (og halde den i tråd med
   js/version.js: cache-taggen er v<versjon>-<build>). */
const APP_VERSION = '1.4.1';
const BUILD = '1';
const CACHE = 'xtab-v' + APP_VERSION + '-' + BUILD;

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/main.js',
  './js/ui.js',
  './js/store.js',
  './js/tasks.js',
  './js/niva.js',
  './js/avatar.js',
  './js/scoring.js',
  './js/games.js',
  './js/rng.js',
  './js/i18n.js',
  './loc/nn.json',
  './loc/nb.json',
  './loc/se.json',
  './loc/en.json',

  './js/version.js',
  './img/avatars/pool.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './icons/favicon-32.png',
];

// Avatar-samlinga (256 jpg, ca 3 MB) precachast frå pool.json — galleriet verkar offline.
async function forhandsnutAvatarar(cache) {
  const r = await cache.match('./img/avatars/pool.json');
  if (!r) return;
  const { files } = await r.json();
  await Promise.allSettled(
    files.map(f => cache.add(new Request('img/avatars/' + f, { cache: 'reload' }))));
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // allSettled: eitt dårleg URL-tomlar ikkje heile cache-et (atomisk engangsliste er forbudt).
    await Promise.allSettled(ASSETS.map(u => cache.add(new Request(u, { cache: 'reload' }))));
    await forhandsnutAvatarar(cache);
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
