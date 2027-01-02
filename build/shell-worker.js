// Vite substitutes a release-specific allowlist containing public startup assets only.
const files = __PUBLIC_FILES__;
const prefix = 'documind-shell-';
const cacheName = prefix + '__RELEASE__';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const page = await fetch('/', {credentials:'omit', cache:'no-store', redirect:'error'});
    if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) throw Error('No public shell');
    const html = await page.clone().text();
    if (!files.every(file => html.includes(file))) throw Error('Deployment changed during install');
    await cache.addAll(files.map(file => new Request(file, {credentials:'omit', redirect:'error'})));
    await cache.put('/', page);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
  })());
});

async function navigate(request) {
  const cache = await caches.open(cacheName).catch(() => null);
  const saved = await cache?.match('/').catch(() => null);
  const age = Date.now() - Date.parse(saved?.headers.get('date') || '');
  const usable = saved && age >= 0 && age < 86400000;
  // Repeated visits can start immediately. A hard refresh still prefers the network.
  if (usable && age < 60000 && request.cache !== 'reload') return saved;
  const live = fetch(request);
  if (!usable) return live;
  const result = await Promise.race([
    live.catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), 350))
  ]);
  return !result || [502, 503, 504].includes(result.status) ? saved : result;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.search || request.headers.has('authorization')) return;
  if (url.pathname === '/' && request.mode === 'navigate') {
    event.respondWith(navigate(request));
  } else if (files.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(url.href)).catch(()=>null)
      .then(saved => saved || fetch(request)));
  }
});
