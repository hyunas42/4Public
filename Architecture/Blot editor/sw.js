const CACHE_NAME = 'blot-editor-offline-v1';
const APP_SHELL = ['./', './index.html'];
const CDN_LIBS = [
  'https://cdn.jsdelivr.net/npm/utif@3.1.0/UTIF.min.js',
  'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      // Best-effort caching of CDN libs so TIFF/PPTX can also work offline after first visit
      await Promise.allSettled(
        CDN_LIBS.map(async (url) => {
          const res = await fetch(url, { mode: 'cors' });
          if (res.ok) await cache.put(url, res);
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Do not intercept live GitHub API calls (workshop menu handles offline cache itself)
  if (url.hostname === 'api.github.com') return;

  // Navigation requests (opening the app URL, including ?lang=... query params)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('./index.html');
          return cached || caches.match('./');
        })
    );
    return;
  }

  // Same-origin assets & cached CDN libraries: cache-first with background refresh
  if (url.origin === self.location.origin || CDN_LIBS.includes(req.url)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});