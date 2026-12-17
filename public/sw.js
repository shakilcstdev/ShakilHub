// Minimal service worker: makes the site installable. It does not cache anything,
// so a new deploy is always loaded fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
