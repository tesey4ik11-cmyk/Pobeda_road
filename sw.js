/* Service worker: обновления всегда из сети, кэш — только офлайн-подстраховка.
   ВАЖНО: версия кэша поднимается при каждом релизе. */
const CACHE_NAME = 'tutaev-walk-v44';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('tutaev-walk-v') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function putInCache(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return;
  const copy = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isHtml = request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html');
  const isCode = /\.(js|css|json|webmanifest)$/.test(url.pathname) || request.destination === 'script' || request.destination === 'style';

  // HTML — строго из сети, без HTTP-кэша; офлайн — последняя копия
  if (isHtml) {
    event.respondWith(
      fetch(request, { cache: 'reload' })
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html'))),
    );
    return;
  }

  // Код, стили и данные — только из сети мимо HTTP-кэша, иначе хостинг держит старую версию
  if (isCode) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Картинки/текстуры — cache-first с фоновым обновлением
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request, { cache: 'no-store' })
        .then((response) => {
          putInCache(request, response);
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
