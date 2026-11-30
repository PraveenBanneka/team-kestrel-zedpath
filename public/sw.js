// NowWhat is a plain website now (Praveen 2026-11-30: "remove the app web app thingy for now"). Nothing registers this
// worker any more; it exists only so that phones which installed the old one get this version on their next update check,
// which deletes the old saved copies and removes itself. It handles no requests, so every page comes from the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('zedpath-')).map(k => caches.delete(k))))
    .then(() => self.registration.unregister())
    .then(() => self.clients.matchAll({ type: 'window' }))
    .then(list => Promise.all(list.map(c => c.navigate ? c.navigate(c.url).catch(() => {}) : null))));
});
