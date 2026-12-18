const CACHE_PREFIX = 'oscar-zx-';
const CACHE = 'oscar-zx-v09-preview03-controls';
const ASSETS = [
  './', './index.html', './fuse-test/fuse-browser.js', './manifest.webmanifest',
  './logo.jpg', './icon-192.png', './icon-512.png', './touch-controls.js',
  './fuse-test/runtime/fuse.js', './fuse-test/runtime/fuse.wasm',
  './fuse-test/runtime/fuse.data'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && new URL(event.request.url).origin === location.origin) {
    event.respondWith(caches.match(event.request).then(response => response || fetch(event.request)));
  }
});
