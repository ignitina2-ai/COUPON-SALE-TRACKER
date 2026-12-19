const CACHE_NAME = 'coupon-sale-assets-v9';
const PRECACHE_ASSETS = [
  '/icon-192.png',
  '/notification-badge-72.png',
  '/notification-badge.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);

  // Skip caching internal APIs, Firebase endpoints, and external requests
  if (
    requestUrl.origin !== self.location.origin ||
    requestUrl.pathname.startsWith('/api/') ||
    requestUrl.pathname === '/sw.js' ||
    requestUrl.pathname.startsWith('/@vite') ||
    requestUrl.pathname.startsWith('/src/') ||
    event.request.url.includes('firestore.googleapis.com') ||
    event.request.url.includes('googleapis.com')
  ) {
    return;
  }

  const isNavigate = event.request.mode === 'navigate' || requestUrl.pathname === '/' || requestUrl.pathname === '/index.html';
  const isCodeAsset = /\.(js|mjs|css)$/i.test(requestUrl.pathname);

  // Never serve stale HTML for navigation requests — always try fresh network first
  if (isNavigate) {
    event.respondWith(
      fetch(requestUrl.href, { cache: 'no-store' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
            if (contentType.includes('text/html')) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put('/index.html', responseToCache).catch(() => {});
              });
            }
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = (await caches.match('/index.html')) || (await caches.match(event.request));
          if (cached) return cached;
          return new Response(
            '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SCC Trust</title></head><body style="margin:0;background:#0A3C6E;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px;"><div><h2 style="margin:0 0 8px">No Internet Connection</h2><p style="opacity:.85;font-size:14px">Please check your connection and tap Reload.</p><button onclick="location.reload()" style="margin-top:16px;padding:10px 22px;border:0;border-radius:10px;background:#1783C1;color:#fff;font-weight:700;font-size:14px;">Reload</button></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Network-First for assets, strictly blocking HTML fallback responses from poisoning JS/CSS cache
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
          const isPoisonedHtml = isCodeAsset && contentType.includes('text/html');
          if (!isPoisonedHtml) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache).catch(() => {});
            });
          }
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }
        return Response.error();
      })
  );
});

// OS-level Web Push handler (fires even when the app & browser are completely closed)
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (_err) {
      try {
        payload = { body: event.data.text() };
      } catch (_e2) {
        payload = {};
      }
    }
  }

  const title = payload.title || 'SCC Trust Alert';
  const body = payload.body || 'You have a new update.';
  const options = {
    body,
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/notification-badge-72.png',
    vibrate: [200, 100, 200],
    tag: payload.tag || `scc-push-${Date.now()}`,
    renotify: true,
    requireInteraction: false,
    timestamp: payload.timestamp || Date.now(),
    data: {
      url: payload.url || '/',
      dateOfArrival: Date.now(),
    },
    ...(payload.options || {}),
  };

  event.waitUntil(
    self.registration.showNotification(title, options).catch(() => {
      // Fallback without custom icon/badge in case mobile proxy blocked asset fetch
      return self.registration.showNotification(title, {
        body,
        tag: options.tag,
        renotify: true,
        data: options.data,
      });
    })
  );
});

// Handle notification tap: focus open window or launch app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Handle automatic browser push subscription rotation in background
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      let applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
      if (!applicationServerKey) {
        const res = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
        if (res.ok) {
          const { publicKey } = await res.json();
          if (publicKey) {
            const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
            const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
            const rawData = atob(base64);
            const outputArray = new Uint8Array(rawData.length);
            for (let i = 0; i < rawData.length; ++i) {
              outputArray[i] = rawData.charCodeAt(i);
            }
            applicationServerKey = outputArray;
          }
        }
      }
      if (!applicationServerKey) return;

      const newSubscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });

      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientsList) {
        client.postMessage({
          type: 'PUSH_SUBSCRIPTION_CHANGED',
          subscription: newSubscription.toJSON(),
        });
      }
    } catch (err) {
      console.warn('SW pushsubscriptionchange recovery warning:', err);
    }
  })());
});
