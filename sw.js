/**
 * XYNRA SYSTEM - Service Worker
 * Provides offline support and caching
 */

const CACHE_NAME = 'xynra-v1.3.0';
const STATIC_CACHE = 'xynra-static-v1.3.0';
const DYNAMIC_CACHE = 'xynra-dynamic-v1.3.0';
const API_CACHE = 'xynra-api-v1.3.0';

// Root is resolved from the service worker scope so the app works both
// when served at the domain root (Vercel project root) and under /xynra/.
const BASE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, '') || '';

// Files to cache immediately (paths relative to BASE_PATH)
const STATIC_ASSETS = [
    `${BASE_PATH}/`,
    `${BASE_PATH}/index.html`,
    `${BASE_PATH}/offline.html`,
    `${BASE_PATH}/manifest.json`,
    `${BASE_PATH}/css/variables.css`,
    `${BASE_PATH}/css/reset.css`,
    `${BASE_PATH}/css/layout.css`,
    `${BASE_PATH}/css/components.css`,
    `${BASE_PATH}/css/pos.css`,
    `${BASE_PATH}/css/dashboard.css`,
    `${BASE_PATH}/css/reports.css`,
    `${BASE_PATH}/css/inventory.css`,
    `${BASE_PATH}/css/settings.css`,
    `${BASE_PATH}/css/responsive.css`,
    `${BASE_PATH}/js/main.js`,
    `${BASE_PATH}/js/app.js`,
    `${BASE_PATH}/js/state.js`,
    `${BASE_PATH}/js/router.js`,
    `${BASE_PATH}/js/api.js`,
    `${BASE_PATH}/js/ui.js`,
    `${BASE_PATH}/js/notification.js`,
    `${BASE_PATH}/js/modal.js`,
    `${BASE_PATH}/js/auth.js`,
    `${BASE_PATH}/js/keyboard.js`,
    `${BASE_PATH}/js/theme.js`,
    `${BASE_PATH}/js/business-types.js`,
    `${BASE_PATH}/js/export.js`,
    `${BASE_PATH}/js/pos.js`,
    `${BASE_PATH}/js/receipt.js`,
    `${BASE_PATH}/js/dashboard.js`,
    `${BASE_PATH}/js/inventory.js`,
    `${BASE_PATH}/js/reports.js`,
    `${BASE_PATH}/js/settings.js`,
    `${BASE_PATH}/js/stock-opname.js`,
    `${BASE_PATH}/js/transactions.js`,
    `${BASE_PATH}/js/offline-db.js`,
    `${BASE_PATH}/js/sync-manager.js`,
    `${BASE_PATH}/js/connectivity.js`,
    `${BASE_PATH}/assets/logo-xynra.png`,
    `${BASE_PATH}/assets/logo.svg`,
    `${BASE_PATH}/assets/icon-72.png`,
    `${BASE_PATH}/assets/icon-96.png`,
    `${BASE_PATH}/assets/icon-128.png`,
    `${BASE_PATH}/assets/icon-144.png`,
    `${BASE_PATH}/assets/icon-152.png`,
    `${BASE_PATH}/assets/icon-192.png`,
    `${BASE_PATH}/assets/icon-384.png`,
    `${BASE_PATH}/assets/icon-512.png`,
    `${BASE_PATH}/assets/icon-maskable-512.png`
];

const STATIC_ASSET_PATHS = new Set(STATIC_ASSETS.filter(asset => !asset.endsWith('/')));

// Cache strategies
const CACHE_STRATEGIES = {
    // Cache first, then network
    cacheFirst: async (request, cacheName) => {
        const cache = await caches.open(cacheName);
        const cachedResponse = await cache.match(request);
        if (cachedResponse) return cachedResponse;

        try {
            const networkResponse = await fetch(request);
            if (networkResponse.ok) {
                cache.put(request, networkResponse.clone());
            }
            return networkResponse;
        } catch (error) {
            return new Response('Offline', { status: 503 });
        }
    },

    // Network first, then cache
    networkFirst: async (request, cacheName) => {
        const cache = await caches.open(cacheName);
        try {
            const networkResponse = await fetch(request);
            if (networkResponse.ok) {
                cache.put(request, networkResponse.clone());
            }
            return networkResponse;
        } catch (error) {
            const cachedResponse = await cache.match(request);
            if (cachedResponse) return cachedResponse;
            return new Response(JSON.stringify({ error: 'Offline', offline: true }), {
                status: 503,
                headers: { 'Content-Type': 'application/json' }
            });
        }
    },

    // Network first for JS/CSS shell assets, falling back to cache offline.
    networkFirstAsset: async (request, cacheName) => {
        const cache = await caches.open(cacheName);
        try {
            const networkResponse = await fetch(request);
            if (networkResponse.ok) {
                cache.put(request, networkResponse.clone());
            }
            return networkResponse;
        } catch (error) {
            const cachedResponse = await cache.match(request);
            if (cachedResponse) return cachedResponse;
            return new Response('Offline', {
                status: 503,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
        }
    },

    // Network first for navigations; offline falls back to the cached app shell.
    navigation: async (request) => {
        try {
            const networkResponse = await fetch(request);
            if (networkResponse.ok) {
                const cache = await caches.open(DYNAMIC_CACHE);
                cache.put(request, networkResponse.clone());
            }
            return networkResponse;
        } catch (error) {
            const dynamicCache = await caches.open(DYNAMIC_CACHE);
            const cached = await dynamicCache.match(request);
            if (cached) return cached;
            const staticCache = await caches.open(STATIC_CACHE);
            return (await staticCache.match(`${BASE_PATH}/index.html`))
                || (await staticCache.match(`${BASE_PATH}/`))
                || (await staticCache.match(`${BASE_PATH}/offline.html`))
                || new Response('Offline', {
                    status: 503,
                    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                });
        }
    },

    // Stale while revalidate
    staleWhileRevalidate: async (request, cacheName) => {
        const cache = await caches.open(cacheName);
        const cachedResponse = await cache.match(request);

        const fetchPromise = fetch(request).then(networkResponse => {
            if (networkResponse.ok) {
                cache.put(request, networkResponse.clone());
            }
            return networkResponse;
        }).catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
    }
};

// Install event - cache static assets (resilient: one missing asset must not
// abort the whole install, otherwise the app loses offline support entirely).
self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(STATIC_CACHE);
        console.log('[SW] Caching static assets');
        await Promise.all(STATIC_ASSETS.map(async asset => {
            try {
                // Request with cache: 'reload' so we don't cache stale responses.
                const request = new Request(asset, { cache: 'reload' });
                const response = await fetch(request);
                if (response && (response.ok || response.type === 'opaque')) {
                    await cache.put(asset, response);
                }
            } catch (error) {
                console.warn('[SW] Skipped asset during install:', asset, error?.message || error);
            }
        }));
        await self.skipWaiting();
    })());
});

// Activate event - clean up old caches and refresh stale clients after upgrades
self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        const oldCaches = cacheNames.filter(name =>
            name.startsWith('xynra-') && name !== STATIC_CACHE && name !== DYNAMIC_CACHE && name !== API_CACHE
        );
        await Promise.all(oldCaches.map(name => caches.delete(name)));
        await self.clients.claim();

        // Returning visitors may still be running JS cached by an older SW
        // version. Reload their windows once so they pick up the new assets.
        if (oldCaches.length > 0) {
            const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            await Promise.all(clientList.map(client => client.navigate(client.url).catch(() => null)));
        }
    })());
});

// Fetch event - handle requests
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET requests
    if (request.method !== 'GET') {
        // For mutations, try network first, queue if offline
        event.respondWith(
            fetch(request).catch(() => {
                // Queue for background sync
                return new Response(JSON.stringify({ error: 'Offline', queued: true }), {
                    status: 503,
                    headers: { 'Content-Type': 'application/json' }
                });
            })
        );
        return;
    }

    // Skip chrome-extension and other non-http requests
    if (!url.protocol.startsWith('http')) return;

    // API requests - network first with cache fallback
    if (url.pathname.startsWith(`${BASE_PATH}/api/`) || url.pathname === `${BASE_PATH}/api`) {
        event.respondWith(CACHE_STRATEGIES.networkFirst(request, API_CACHE));
        return;
    }

    // Navigations (HTML documents) - always try network first so new
    // deployments are picked up immediately; offline uses the cached shell.
    if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
        event.respondWith(CACHE_STRATEGIES.navigation(request));
        return;
    }

    // Static assets - network first with cache fallback (offline support)
    if (STATIC_ASSET_PATHS.has(url.pathname)) {
        event.respondWith(CACHE_STRATEGIES.networkFirstAsset(request, STATIC_CACHE));
        return;
    }

    // Other assets (images, fonts, etc.) - stale while revalidate
    event.respondWith(CACHE_STRATEGIES.staleWhileRevalidate(request, DYNAMIC_CACHE));
});

// Background sync for queued mutations
self.addEventListener('sync', event => {
    if (event.tag === 'sync-mutations') {
        event.waitUntil(syncMutations());
    }
});

async function syncMutations() {
    const cache = await caches.open('xynra-mutations');
    const requests = await cache.keys();

    for (const request of requests) {
        try {
            await fetch(request);
            await cache.delete(request);
        } catch (error) {
            console.log('[SW] Failed to sync mutation:', error);
        }
    }
}

// Push notifications
self.addEventListener('push', event => {
    if (!event.data) return;

    const data = event.data.json();
    const options = {
        body: data.body,
        icon: `${BASE_PATH}/assets/icon-192.png`,
        badge: `${BASE_PATH}/assets/icon-72.png`,
        vibrate: [100, 50, 100],
        data: data.data || {},
        actions: data.actions || [],
        requireInteraction: data.requireInteraction || false,
        tag: data.tag || 'xynra-notification'
    };

    event.waitUntil(
        self.registration.showNotification(data.title, options)
    );
});

// Notification click
self.addEventListener('notificationclick', event => {
    event.notification.close();

    if (event.action) {
        // Handle action buttons
        console.log('[SW] Notification action:', event.action);
    }

    // Always focus an existing app window when possible, or open the app.
    const targetUrl = (event.notification.data && event.notification.data.url)
        ? new URL(event.notification.data.url, self.location.origin).href
        : `${BASE_PATH}/`;
    const appPathPrefix = `${BASE_PATH}/` || '/';

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
            for (const client of clientList) {
                try {
                    const clientUrl = new URL(client.url);
                    if (clientUrl.href.startsWith(targetUrl) && 'focus' in client) {
                        return client.focus();
                    }
                } catch (_) { /* ignore invalid URLs */ }
            }
            for (const client of clientList) {
                try {
                    const clientUrl = new URL(client.url);
                    if (clientUrl.pathname.startsWith(appPathPrefix) && 'focus' in client) {
                        return client.focus();
                    }
                } catch (_) { /* ignore invalid URLs */ }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(targetUrl);
            }
        })
    );
});

// Message from main thread
self.addEventListener('message', event => {
    if (event.data === 'skipWaiting') {
        self.skipWaiting();
    }

    if (event.data === 'clearCache') {
        caches.keys().then(names => {
            names.forEach(name => caches.delete(name));
        });
    }

    if (event.data?.type === 'cacheUrls') {
        event.waitUntil(
            caches.open(DYNAMIC_CACHE).then(cache => cache.addAll(event.data.urls))
        );
    }
});

// Periodic cleanup
self.addEventListener('periodicsync', event => {
    if (event.tag === 'cleanup-cache') {
        event.waitUntil(cleanupOldCaches());
    }
});

async function cleanupOldCaches() {
    const cache = await caches.open(DYNAMIC_CACHE);
    const requests = await cache.keys();
    const now = Date.now();
    const MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

    for (const request of requests) {
        const response = await cache.match(request);
        const dateHeader = response.headers.get('date');
        if (dateHeader) {
            const responseDate = new Date(dateHeader).getTime();
            if (now - responseDate > MAX_AGE) {
                await cache.delete(request);
            }
        }
    }
}

console.log('[SW] XYNRA SYSTEM Service Worker loaded');