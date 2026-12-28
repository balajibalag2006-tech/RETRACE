/**
 * RETRACE Progressive Web App Service Worker
 * Universal Digital Trace Platform — Local-First Offline Shell
 *
 * Cache Version: retrace-shell-v1
 *
 * CRITICAL SECURITY INVARIANTS:
 * - NEVER cache API credentials or authentication tokens.
 * - NEVER cache remote AI requests or responses (/api/investigator).
 * - NEVER cache POST, PUT, DELETE, or PATCH mutations.
 * - ONLY cache same-origin static assets and core application shell.
 * - Safe versioned cleanup of obsolete caches on activation.
 */

const CACHE_NAME = 'retrace-shell-v1';

const APP_SHELL_URLS = [
  '/app',
  '/offline',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

// URLs that must NEVER be stored in the Service Worker cache
const SENSITIVE_URL_PATTERNS = [
  /\/api\/investigator/,
  /\/api\/auth/,
  /\/api\/token/,
  /\/api\/secret/,
];

/**
 * Checks if a request targets sensitive endpoints that must bypass caching.
 */
function isSensitiveRequest(request) {
  const url = new URL(request.url);

  // Check URL path against sensitive patterns
  if (SENSITIVE_URL_PATTERNS.some((pattern) => pattern.test(url.pathname))) {
    return true;
  }

  // Check for presence of Authorization headers
  if (request.headers && request.headers.has('authorization')) {
    return true;
  }

  // Check for mutations
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return true;
  }

  // Check cross-origin requests
  if (url.origin !== self.location.origin) {
    return true;
  }

  return false;
}

// 1. Installation: Pre-cache core application shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(APP_SHELL_URLS).catch((err) => {
          console.warn('[RETRACE SW] Pre-caching partial failure (assets may be dynamic):', err);
        });
      })
      .then(() => self.skipWaiting())
  );
});

// 2. Activation: Clean up obsolete caches and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_NAME && name.startsWith('retrace-shell-')) {
              console.log('[RETRACE SW] Purging obsolete cache version:', name);
              return caches.delete(name);
            }
            return Promise.resolve(false);
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

// 3. Fetch Strategy: Network-First for Navigation, Cache-First for Static Assets, Network-Only for Sensitive API
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Sensitive or mutation requests: Network Only (NEVER cached)
  if (isSensitiveRequest(request)) {
    event.respondWith(fetch(request));
    return;
  }

  const url = new URL(request.url);

  // Static Assets (_next/static, icons, images, fonts): Stale-While-Revalidate
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          // Fetch update in background
          fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
              }
            })
            .catch(() => {});
          return cachedResponse;
        }

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // HTML Page Navigation: Network-First with Offline Fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(async () => {
          // If network is offline, attempt cached version of this page
          const cachedPage = await caches.match(request);
          if (cachedPage) {
            return cachedPage;
          }
          // Otherwise fall back to dedicated offline shell
          const offlineFallback = await caches.match('/offline');
          if (offlineFallback) {
            return offlineFallback;
          }
          // Fallback to app shell
          return caches.match('/app');
        })
    );
    return;
  }

  // Default: Network with Cache Fallback
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
