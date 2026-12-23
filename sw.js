// Saved copy first, so the app opens at once on any signal. Each time it opens, a fresh copy is fetched
// in the background and used from the next opening. Files are replaced all together or not at all.
const CACHE = 'bedscore';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'engine.js', 'store.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'calculators/index.json'];

async function refresh() {
  const fresh = (f) => new Request(f, { cache: 'no-cache' });
  const ids = await (await fetch(fresh('calculators/index.json'))).json();
  const cache = await caches.open(CACHE);
  await cache.addAll([...FILES, ...ids.map((id) => `calculators/${id}.json`)].map(fresh));
}

self.addEventListener('install', (e) => e.waitUntil(refresh().then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((saved) => saved ?? fetch(e.request)));
  // Wait until this opening has read all its files, so it never mixes old and new ones.
  if (e.request.mode === 'navigate') e.waitUntil(new Promise((done) => setTimeout(done, 3000)).then(refresh).catch(() => {}));
});
