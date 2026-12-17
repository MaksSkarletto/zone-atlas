'use strict';

const cachePrefix = 'zone-atlas:' + self.registration.scope + ':';
const cacheName = cachePrefix + '1';
const shell = [
  'index.html','atlas.css','atlas.js','x10-encounter.js','pwa.js','manifest.webmanifest',
  'data/atlas-data.js','data/anomaly-fields.js','data/transitions.js','data/x10-encounter.js',
  'data/x10-plans.js','icons/atlas-192.png','icons/atlas-512.png'
];
const offlineHome = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell.map(file => new URL(file, self.registration.scope).href))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  const response = fetch(request);
  event.respondWith(response.catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(request) ??
      (request.mode === 'navigate' ? await cache.match(offlineHome) : null) ??
      Response.error();
  }));
  event.waitUntil(response.then(async result => {
    if (!result.ok || result.status === 206) return;
    const copy = result.clone();
    const cache = await caches.open(cacheName);
    await cache.put(request, copy);
  }).catch(() => {}));
});
