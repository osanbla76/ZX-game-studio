const CACHE_PREFIX = 'oscar-zx-';
const CACHE = 'oscar-zx-v12-transparent-logo-joystick';
const ASSETS = [
  './', './index.html', './fuse-test/fuse-browser.js', './manifest.webmanifest',
  './assets/branding/logo-transparent.png',
  './assets/branding/logo-transparent-180.png',
  './assets/branding/logo-transparent-192.png',
  './assets/branding/logo-transparent-512.png',
  './touch-controls.js', './virtual-keyboards.js',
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
