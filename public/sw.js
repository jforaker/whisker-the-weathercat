// Whisker's service worker: keeps the app shell (and fonts) available offline.
// Forecasts aren't cached here; the app keeps the last one in localStorage
// and replays it with an "offline" note.
const SHELL = 'whisker-shell-v1';
const FONTS = 'whisker-fonts-v1';
const SCOPE = self.registration.scope;
const NAV_TIMEOUT_MS = 3500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const res = await fetch(SCOPE, { cache: 'no-cache' });
      const html = await res.clone().text();
      // Precache everything the page itself references on this origin (hashed JS/CSS, icons, manifest).
      const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((m) => new URL(m[1], SCOPE).href)
        .filter((u) => u.startsWith(SCOPE));
      await cache.put(SCOPE, res);
      await cache.addAll([...new Set(urls)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [SHELL, FONTS];
      for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function fromNetworkFirst(request) {
  const cache = await caches.open(SHELL);
  const network = fetch(request).then((res) => {
    if (res.ok) cache.put(SCOPE, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
    /* offline: fall through */
  }
  return (await cache.match(SCOPE)) ?? network;
}

async function fromCacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && request.url.startsWith(SCOPE)) {
    event.respondWith(fromNetworkFirst(request));
  } else if (request.url.startsWith(SCOPE)) {
    // Built assets have content hashes in their names, so a cached copy is always correct.
    event.respondWith(fromCacheFirst(request, SHELL));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(fromCacheFirst(request, FONTS));
  }
  // Everything else (the weather APIs) goes straight to the network.
});
