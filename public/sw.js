/* THE STACK IS BACK — lightweight PWA service worker.
   - Never touches /api/* (balances, bets, leaderboards, Twitch live, live-session, bug reports stay 100% live).
   - Network-first for page navigations so new deploys show up immediately.
   - Cache-first for hashed /assets/*, stale-while-revalidate for /icons/*.
   - Versioned caches; old versions are removed on activate. */
const VERSION = 'stack-pwa-v1'
const STATIC_CACHE = VERSION + '-static'
const PAGE_CACHE = VERSION + '-pages'
const KEEP = [STATIC_CACHE, PAGE_CACHE]

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.startsWith('stack-pwa-') && !KEEP.includes(k)).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

function isCacheable(res) {
  return res && res.ok && res.type === 'basic' && !res.redirected
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE)
  try {
    const fresh = await fetch(request)
    if (isCacheable(fresh)) cache.put(request, fresh.clone()).catch(() => {})
    return fresh
  } catch (err) {
    const cached = (await cache.match(request)) || (await cache.match('/')) || (await cache.match('/index.html'))
    if (cached) return cached
    throw err
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const fresh = await fetch(request)
  if (isCacheable(fresh)) cache.put(request, fresh.clone()).catch(() => {})
  return fresh
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(request)
  const network = fetch(request).then((fresh) => {
    if (isCacheable(fresh)) cache.put(request, fresh.clone()).catch(() => {})
    return fresh
  })
  if (cached) {
    network.catch(() => {})
    return cached
  }
  return network
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  let url
  try { url = new URL(request.url) } catch { return }
  if (url.origin !== self.location.origin) return
  // Live data: never intercept, never cache.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return
  // Never cache the service worker or manifest themselves.
  if (url.pathname === '/sw.js' || url.pathname === '/manifest.webmanifest') return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
    return
  }
  if (url.pathname.startsWith('/icons/')) {
    event.respondWith(staleWhileRevalidate(request))
  }
})
