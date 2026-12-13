// Service worker : l'appli fonctionne hors connexion (les fichiers de l'appli sont gardés en cache).
// Les données de l'élève, elles, sont dans IndexedDB (voir js/store.js).
const VERSION = 'pengu-desk-v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/model.js', 'js/ui.js', 'js/ics.js', 'js/weather.js', 'js/connectors/index.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon.svg', 'icons/icon-square-180.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Fichiers de l'appli : réseau d'abord (mises à jour immédiates), cache si hors connexion.
// Autres sites (météo, calendriers) : jamais mis en cache ici.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
// Clic sur une notification : ouvre l'appli
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window'}).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow('./')));
});
