// ════════════════════════════════════════════════════════════════════
// M.U.S.C.L.E. Collector — sw.js  (service worker)
// ────────────────────────────────────────────────────────────────────
// Offline-first PWA cache. Bump CACHE on every release (keep it in step
// with APP_VERSION in js/app.js). Strategy:
//   • app shell + local assets → cache-first, populated on install. That
//     includes index.html, so the page and its script are always one version
//   • figure pictures (raw.githubusercontent) → cache-first, rechecked daily
//   • the catalog → network-first, saved copy after 2.5s or offline
// A new version downloads completely, then WAITS. The app shows a bar, and the
// tap on it (SKIP_WAITING) is what switches over; closing every window does too.
// Same method as the MOTU Collector app.
// ════════════════════════════════════════════════════════════════════

const VERSION = '4.3';
const CACHE = `muscle-v${VERSION}`;
// Pictures outlive releases on purpose. This cache used to carry the version in
// its name too, so every update threw away every picture on the phone.
const IMAGES = 'muscle-images';
const DAY = 24 * 60 * 60 * 1000;
const MAX_PICTURES = 900;

// Local app shell — everything needed to boot offline.
const CORE = [
  './',
  'index.html',
  'manifest.json',
  'figures.json',
  'css/app.css',
  'css/fonts.css',
  'fonts/anton-400.woff2',
  'fonts/barlow-400.woff2',
  'fonts/barlow-500.woff2',
  'fonts/barlow-600.woff2',
  'fonts/barlow-700.woff2',
  'js/app.js',
  // App artwork, loaded from this origin so these copies are the ones used.
  'images/muscle_burst.webp',
  'images/muscle_logo.webp',
  'images/kinnikuman.webp',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // All or nothing. A miss used to be skipped and the old copy then deleted, so
    // one dropped request could leave an app that would not start offline. Now a
    // failure keeps the working version and the browser tries again later.
    // Each file is read to the end as it arrives: six unread ones use up every
    // connection an HTTP/1.1 network allows, and the rest would wait forever.
    const got = await Promise.all(CORE.map(async url => {
      const res = await fetch(url, { cache: 'reload' });
      if (!res.ok) throw new Error(`install: ${url} ${res.status}`);
      const type = res.headers.get('Content-Type') || '';
      return [url, new Response(await res.blob(), { headers: { 'Content-Type': type } })];
    }));
    // Pages up to 4.2 have no bar and can't ask, so for them it still takes over
    // by itself, as it always did.
    const cannotAsk = (await caches.keys()).some(k => /^muscle-v([0-3]\.|4\.[0-2]$)/.test(k));
    const cache = await caches.open(CACHE);
    await Promise.all(got.map(([url, res]) => cache.put(url, res)));
    if (cannotAsk) self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(k => k !== CACHE && k !== IMAGES)
      .map(k => caches.delete(k)));
    await self.clients.claim();
    // Tell open tabs a new version is live — but not on a first visit, when
    // there was no older version to update from.
    if (!keys.some(k => k.startsWith('muscle-v') && k !== CACHE)) return;
    const clients = await self.clients.matchAll({ type: 'window' });
    for (const client of clients) client.postMessage({ type: 'UPDATE_AVAILABLE', version: VERSION });
  })());
});

// Every download this version has going. A waiting version can't take over until
// they end, so a tap on the update bar ends them (FINISH, below). It has to be done
// from in here: when the PAGE drops its pictures instead, the browser goes on
// counting them as open and the switch can hang for a minute or more.
let downloads = new AbortController();
const isRaw = url => url.hostname === 'raw.githubusercontent.com';

// Fetched with CORS rather than as the opaque response an <img> would get.
// Browsers charge several MB of quota for each opaque entry, however small, and
// a canvas can't use one. The timestamp is ours; the Date header isn't readable.
async function fetchPicture(cache, url) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal: downloads.signal });
  if (!res.ok) return res;
  const headers = { 'Content-Type': res.headers.get('Content-Type') || '', 'X-Cached-At': String(Date.now()) };
  const copy = new Response(await res.blob(), { headers });
  await cache.put(url, copy.clone()).catch(() => {});
  return copy;
}
async function picture(event) {
  const url = event.request.url;
  const cache = await caches.open(IMAGES);
  const hit = await cache.match(url);
  if (hit) {
    if (Date.now() - Number(hit.headers.get('X-Cached-At') || 0) > DAY)
      event.waitUntil(fetchPicture(cache, url).then(() => trim(cache)).catch(() => {}));
    return hit;
  }
  try { return await fetchPicture(cache, url); }
  catch { return Response.error(); }
}
// Oldest first, but never the small poster copies — those are the offline sheet.
async function trim(cache) {
  const big = (await cache.keys()).filter(r => !/\.(webp|json)$/.test(r.url));
  await Promise.all(big.slice(0, Math.max(0, big.length - MAX_PICTURES)).map(r => cache.delete(r)));
}
async function catalog(request) {
  const cache = await caches.open(IMAGES);
  const net = fetch(request.url, { mode: 'cors', credentials: 'omit', cache: 'no-cache', signal: downloads.signal }).then(async res => {
    if (!res.ok) throw new Error('http');
    await cache.put(request.url, res.clone());
    return res;
  });
  const hit = await cache.match(request.url);
  if (!hit) return net.catch(() => Response.error());
  return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(() => r(hit), 2500))]);
}

// Only ever this version's own cache: while a new version waits, both are there.
const saved = async request => (await caches.open(CACHE)).match(request);
async function cacheFirst(request) {
  const cached = await saved(request);
  if (cached) return cached;
  try {
    const res = await fetch(request, { signal: downloads.signal });
    if (res && res.ok && new URL(request.url).origin === self.location.origin) {
      const cache = await caches.open(CACHE);
      cache.put(request, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    return new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    // Only the app itself. deploy.html, the editor and poster.html are separate
    // pages and always come from the network.
    const root = new URL('./', self.location).pathname;
    const shell = url.pathname === root || url.pathname === root + 'index.html';
    event.respondWith((async () => {
      const page = await saved('index.html');
      if (shell && page) return page;
      try { return await fetch(request); }
      catch {
        return page || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  if (isRaw(url)) {
    event.respondWith(/\.json$/.test(url.pathname) ? catalog(request) : picture(event));
    return;
  }
  if (url.origin === self.location.origin) { event.respondWith(cacheFirst(request)); return; }
});

// The update bar was tapped.
self.addEventListener('message', event => {
  if (event.data?.type === 'FINISH') { downloads.abort(); downloads = new AbortController(); }
  if (event.data === 'SKIP_WAITING' || event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
