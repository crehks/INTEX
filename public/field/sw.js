// Service worker for the field app (scope /field). A service worker is a small script
// the browser keeps between visits and runs in front of the network for this app's
// pages, so it can answer from a saved copy when there is no signal.
//
// What it caches (the "app shell"): the two field pages, their CSS and JS, the manifest,
// icons and an offline fallback page. None of these contain anyone's data: the pages are
// the same for every staff member (entries are drawn by JavaScript from the phone's own
// IndexedDB queue), so a cached copy can never show one person's data to another.
//
// What it NEVER caches: /field/api/* (session check, CSRF token, sync, review status)
// and any POST. Those always go to the network, so the app never acts on stale
// authentication or another user's response.
//
// Not from IS 403 class code; approved by Cameron 2026-12-01 (CLASS_SCOPE.md).

// Bump VERSION whenever a cached file changes: the new worker installs a fresh cache
// and deletes the old one, so phones pick up the new app on their next online visit.
const VERSION = '2026-12-04.1'; // keep local consent details and saved-photo previews available when editing
const CACHE = `srca-field-${VERSION}`;

// Static files: same for everyone, cached at install.
const STATIC = [
  '/field/offline.html',
  '/field/manifest.webmanifest',
  '/field/icon-192.png',
  '/field/icon-512.png',
  '/favicon-32.png',
  '/css/tokens.css',
  '/css/field.css',
  '/fonts/plus-jakarta-sans-latin.woff2', // the field app's one brand font (field.css)
  '/js/field-sync.js',
  '/js/field-queue.js',
  '/js/field-home.js',
  '/js/field-form.js',
];
// Pages: need a signed-in session to fetch, so they are cached only from real 200
// responses (never a redirect to the sign-in page).
const PAGES = ['/field', '/field/new'];

async function cachePage(cache, path) {
  try {
    const res = await fetch(path, { credentials: 'same-origin', redirect: 'manual' });
    if (res.status === 200 && res.type === 'basic') await cache.put(path, res);
  } catch (err) { /* offline at install: the page is cached on its next online visit */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(STATIC);
    await Promise.all(PAGES.map((p) => cachePage(cache, p)));
    // Take over straight away instead of waiting for every field tab to close.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('srca-field-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// Pages: network first (fresh project list, and a signed-out person is sent to sign
// in), but if the network fails or is too slow, answer from the cache at once. On slow
// 3G a page that never loads is worse than a page that is a day old.
const PAGE_TIMEOUT_MS = 5000;
async function networkFirstPage(event, path) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (res) => {
    if (res.status === 200 && !res.redirected && res.type === 'basic') await cache.put(path, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== 'timeout') return first;
  } catch (err) { /* offline: fall through to the cache */ }
  return (await cache.match(path)) || (await cache.match('/field/offline.html'));
}

// Static files: answer from the cache immediately and refresh the copy in the background
// ("stale while revalidate"), so the app opens fast and updates itself when online.
async function staleWhileRevalidate(event, path) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(path);
  const network = fetch(event.request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(path, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Only this site's GET requests. POSTs (sync, sign-out) pass straight through.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Never touch the API: live session, live token, live data.
  if (url.pathname.startsWith('/field/api/')) return;

  if (event.request.mode === 'navigate') {
    // /field/new?id=... is the same page: the cache key ignores the query string.
    if (PAGES.includes(url.pathname)) { event.respondWith(networkFirstPage(event, url.pathname)); return; }
    if (url.pathname === '/field' || url.pathname.startsWith('/field/')) {
      event.respondWith(fetch(event.request).catch(async () => (await caches.match('/field/offline.html'))));
    }
    return;
  }

  if (STATIC.includes(url.pathname)) event.respondWith(staleWhileRevalidate(event, url.pathname));
});
