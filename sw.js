// Bland Tour Driver offline script. publish.py fills in the version and the shell list.
// The shell is saved at install; each city page is saved the first time it is opened.
// A new version waits until the player taps the update note, which sends {type:'activate-now'}.
const VERSION = '99594d684637';
const SHELL = ["index.html", "credits.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
const PREFIX = 'bland-tour-';
const CACHE = PREFIX + VERSION;
const CITY = /\/drive-[^/]+\.html$/;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bypass the HTTP cache (Pages allows 10 minutes), or a quick follow-up release could save the old shell.
    await Promise.all(SHELL.map(async path => {
      const response = await fetch(path, {cache: 'reload'});
      if (!response.ok) throw new TypeError(`${path}: ${response.status}`);
      await cache.put(path, response);
    }));
    // Keep the cities the player had saved under an older version available offline.
    for (const name of await caches.keys()) {
      if (!name.startsWith(PREFIX) || name === CACHE) continue;
      const old = await caches.open(name);
      for (const request of await old.keys()) {
        if (!CITY.test(new URL(request.url).pathname)) continue;
        try {
          const fresh = await fetch(request.url, {cache: 'reload'});
          if (fresh.ok) await cache.put(request.url, fresh);
        } catch {
          // Offline or failing: activate keeps the old copy instead.
        }
      }
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'activate-now') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const name of await caches.keys()) {
      if (!name.startsWith(PREFIX) || name === CACHE) continue;
      // Keep saved cities this version lacks: a failed re-download, or one opened while it waited.
      const old = await caches.open(name);
      for (const request of await old.keys()) {
        if (!CITY.test(new URL(request.url).pathname) || await cache.match(request.url)) continue;
        const saved = await old.match(request.url);
        if (saved) await cache.put(request.url, saved).catch(() => {});
      }
      await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  url.hash = '';
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(url.href, {ignoreSearch: true});
    if (saved) return saved;
    const response = await fetch(request);
    if (CITY.test(url.pathname) && response.ok) {
      url.search = '';
      // Save in the background: a full store must not turn a page that loaded into an error.
      event.waitUntil(cache.put(url.href, response.clone()).catch(() => {}));
    }
    return response;
  })());
});
