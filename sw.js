// Service worker: bewaart de app op de tablet zodat ze zonder internet werkt.
// Verhoog VERSIE bij elke nieuwe versie van de app.
const VERSIE = 'clubtornooi-v6.1';
const BESTANDEN = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/rules.js',
  './js/store.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/logo.jpg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// cache: 'reload' haalt elk bestand vers op, zodat een nieuwe versie niet uit de browsercache komt.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(BESTANDEN.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((namen) => Promise.all(namen.filter((n) => n !== VERSIE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Eerst uit de opslag op de tablet; lukt dat niet, dan via internet.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((bewaard) => bewaard || fetch(e.request).catch(() => caches.match('./index.html')))
  );
});
