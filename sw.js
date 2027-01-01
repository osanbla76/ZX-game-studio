const CACHE_PREFIX = 'oscar-zx-';
const CACHE = 'oscar-zx-v22-schematics';
const ASSETS = [
  './', './index.html', './sw.js', './manifest.webmanifest',
  './fuse-test/fuse-browser.js', './fuse-test/local-experience.js',
  './fuse-test/runtime/fuse.js', './fuse-test/runtime/fuse.wasm',
  './fuse-test/runtime/fuse.data',
  './tools/preview-netlify/touch-controls.js',
  './tools/preview-netlify/virtual-keyboards.js',
  './tools/preview-netlify/mobile-responsive.css',
  './tools/preview-netlify/preview-redesign.js',
  './tools/preview-netlify/carcasa-ui.js',
  './tools/preview-netlify/original-shell-integration.js',
  './tools/preview-netlify/esquematicos.js',
  './tools/preview-netlify/esquematicos.css',
  './tools/preview-netlify/esquematicos-data.json',
  './tools/preview-netlify/basic-tap.js',
  './tools/preview-netlify/pokes.js',
  './tools/preview-netlify/games-library.js',
  './assets/branding/logo-transparent.png',
  './assets/branding/logo-transparent-180.png',
  './assets/branding/logo-transparent-192.png',
  './assets/branding/logo-transparent-512.png',
  './assets/navigation/icono JUGAR.jpg',
  './assets/navigation/icono PROGRAMAR.jpg',
  './assets/navigation/icono BIBLIOTECA.jpg',
  './assets/navigation/icono DEPURAR.jpg',
  './assets/navigation/icono ESQUEMATICOS.jpg',
  './assets/navigation/icono IA.jpg',
  './assets/navigation/icono AYUDA.jpg',
  './assets/controls/flechas joystick.jpg',
  './assets/controls/iconos teclado.png',
  './assets/controls/iconos botones juego.jpg',
  './assets/actions/icono sonido.png',
  './assets/actions/icono mapas.png',
  './assets/actions/icono laboratorio.png',
  './assets/actions/icono captura.png',
  './assets/actions/icono guardar.png',
  './assets/actions/icono cargar.png',
  './assets/actions/icono trucos.png',
  './assets/actions/icono configurar.png',
  './assets/actions/icono reiniciar.png',
  './assets/actions/icono programa.png',
  './assets/keyboards/teclado 48K.png',
  './assets/keyboards/teclado 128K.png',
  './assets/keyboards/Teclado +2A.png',
  './assets/keyboards/teclado +3.png',
  './assets/program/save.png', './assets/program/load.png',
  './assets/program/export.png', './assets/program/run.png',
  './assets/program/escape.png', './assets/program/back.png'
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
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === location.origin) {
    event.respondWith(caches.match(event.request).then(response => {
      if (response) return response;
      if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });
      return fetch(event.request);
    }));
  }
});
