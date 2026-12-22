// Service Worker: hält die App offline verfügbar. Bei jeder Änderung der Dateien VERSION erhöhen.
const VERSION = 'gs-v26';
const FILES = ['./', 'index.html', 'styles.css', 'js/main.js', 'js/x01.js', 'js/checkout.js', 'js/voice.js', 'js/bot.js', 'js/stats.js', 'js/training.js', 'js/tv.js', 'js/link.js', 'js/fit.js', 'js/theme.js', 'js/tourney.js', 'manifest.webmanifest', 'fonts/Nunito.woff2', 'fonts/Barlow-400.woff2', 'fonts/Barlow-700.woff2', 'fonts/Barlow-900.woff2', 'fonts/Oswald.woff2', 'fonts/BebasNeue.woff2', 'fonts/ArchivoBlack.woff2', 'fonts/Orbitron.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Erst aus dem Netz (damit Updates ankommen), sonst aus dem Speicher
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
