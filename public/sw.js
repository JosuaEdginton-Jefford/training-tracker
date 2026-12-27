// Keeps the app usable at the gym with no signal. The API is never cached.
const CACHE = 'training-v11';
const SHELL = ['/', '/index.html', '/app.js', '/plan.js', '/styles.css', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // Versions up to 8 can't reload themselves, so do it for them. Later ones do it when no field is in use.
    if (old.some(k => { const m = /^training-v(\d+)$/.exec(k); return m && +m[1] <= 8; })) {
      for (const c of await self.clients.matchAll({ type: 'window' })) { try { c.navigate(c.url).catch(() => {}); } catch (err) { /* next launch gets it */ } } // not awaited: the reload waits for this worker to finish activating
    }
  })());
});
// Network first, so a new version shows as soon as you're online; the cache is the fallback
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' })).then(r => {
      if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error())))
  );
});
