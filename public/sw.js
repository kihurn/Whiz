// Caches static assets and one offline page only. Never auth, /api, POST, RSC or signed-in HTML.
// Bump this whenever a file under /mascot changes: those are cached first-hit-wins.
const CACHE = 'whiz-static-v4';
const OFFLINE = '/offline.html';
const STATIC = /^\/(_next\/static|mascot)\//;
const SOUNDS = /^\/sounds\/.+\.mp3$/;
const BGM = /-bgm\.mp3$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (SOUNDS.test(url.pathname)) {
    if (BGM.test(url.pathname)) return;
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok && !res.redirected) void cache.put(req, res.clone());
        return res;
      } catch {
        return (await cache.match(req)) || new Response(null, { status: 504 });
      }
    })());
    return;
  }
  if (STATIC.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) void c.put(req, res.clone());
      return res;
    }));
  }
});

// Reminders. Every push must show a notification, so a bad payload still shows the plain one.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { }
  const str = (v, fallback) => (typeof v === 'string' && v ? v : fallback);
  e.waitUntil(self.registration.showNotification(str(d.title, 'Whiz'), {
    body: str(d.body, 'Your garden is here when you are.'),
    icon: '/mascot/icon-192.png',
    tag: 'whiz-daily',
    renotify: true, // a new one replaces an unread one, but still alerts
    data: { url: str(d.url, '/') },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = new URL('/', self.location.origin);
  try {
    const wanted = new URL(e.notification.data && e.notification.data.url, self.location.origin);
    if (wanted.origin === self.location.origin) url = wanted;
  } catch { }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin);
    if (open) return void await open.focus(); // where she left off, which may be a quiz
    return self.clients.openWindow(url.href);
  }));
});

