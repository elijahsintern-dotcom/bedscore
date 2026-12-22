// Fresh copy first, saved copy when offline or slow, so a corrected calculator reaches you at once.
const CACHE = 'bedscore';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'engine.js', 'store.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'calculators/index.json'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const ids = await (await fetch('calculators/index.json', { cache: 'no-cache' })).json();
  await cache.addAll([...FILES, ...ids.map((id) => `calculators/${id}.json`)].map((f) => new Request(f, { cache: 'no-cache' })));
  self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fresh = fetch(e.request, { cache: 'no-cache' }).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone());
    return r;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(e.request, { ignoreSearch: true });
    if (!saved) return fresh;
    const slow = new Promise((done) => setTimeout(done, 2500, saved));
    return Promise.race([fresh.then((r) => (r.ok ? r : saved)).catch(() => saved), slow]);
  })());
});
