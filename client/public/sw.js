// Network first; if the phone is offline, show the last saved page and scorecard
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  const cache = e.request.method === 'GET' && url.origin === location.origin && !e.request.headers.has('authorization') &&
    (!url.pathname.startsWith('/api/') || url.pathname === '/api/matches/demo')
  if (!cache) return
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open('krikbuzz-v1').then((c) => c.put(e.request, copy)) }
    return res
  }).catch(() => caches.match(e.request)))
})
