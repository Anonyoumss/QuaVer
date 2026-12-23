import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle).map((fileName) => `./${fileName}`);
      const precacheUrls = [
        './',
        './index.html',
        './manifest.webmanifest',
        './icon.svg',
        './fonts/ROBOTO-FLEX-LICENSE.txt',
        './fonts/PLUS-JAKARTA-SANS-LICENSE.txt',
        './OFFLINE-README.txt',
        ...assets,
      ];
      const source = `
const CACHE_NAME = 'quaver-offline-v1';
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};
const APP_SCOPE = new URL('./', self.registration.scope);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('quaver-offline-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith(APP_SCOPE.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => (await caches.match(request)) ||
          (await caches.match(new URL('./index.html', APP_SCOPE))) ||
          Response.error())
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }))
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineServiceWorker()],
  base: './',
});
