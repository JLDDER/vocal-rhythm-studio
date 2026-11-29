/* Vocal Rhythm Studio — Offline-First Service Worker */
const CACHE_NAME = 'vocal-rhythm-studio-v2';

const APP_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/tokens.css',
  './styles/app.css',
  './assets/icon.svg',
  './assets/icon-180.png',
  './assets/icon-512.png',
  './src/main.js',
  './src/core/clock.js',
  './src/core/evaluator.js',
  './src/input/triggerBus.js',
  './src/state/store.js',
  './src/presets/progressions.js',
  './src/presets/drills.js',
  './src/audio/wav.js',
  './src/audio/engine.js',
  './src/audio/instruments/registry.js',
  './src/audio/instruments/woodblock.js',
  './src/audio/instruments/drums.js',
  './src/audio/instruments/piano.js',
  './src/audio/instruments/guitar.js',
  './src/audio/instruments/backbeat.js',
  './src/ui/icons.js',
  './src/ui/grid.js',
  './src/ui/meter.js',
  './src/ui/modals.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
