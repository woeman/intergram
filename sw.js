// Intergram's service worker. It is what lets phones install Intergram as an app,
// and it keeps a copy of the app so it still opens with a weak signal.
// - App files (pages, code, words): fetched fresh when online, saved copy when offline.
// - Pictures and fonts: saved the first time they're seen, then loaded from the device.
// Change VERSION whenever this file changes so phones pick up the new one.
const VERSION = 'v20';
const SHELL = 'intergram-shell-' + VERSION;
const MEDIA = 'intergram-media-' + VERSION;
const MEDIA_MAX = 300; // pictures kept on the device before the oldest are dropped

const SHELL_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/uplink.css',
  'js/app.js', 'js/ads.js', 'js/chatter.js', 'js/drift.js', 'js/feed.js', 'js/forum.js', 'js/inbox.js', 'js/market.js', 'js/talk.js', 'js/stickers.js',
  'js/media.js', 'js/store.js', 'js/theme.js', 'js/ui.js', 'js/util.js', 'js/uplink.js', 'js/headshot.js', 'js/i18n.js', 'js/seen.js', 'js/ai-line.js',
  'data/config.json', 'data/ai-lines.json', 'data/themes.json', 'data/posts.json', 'data/forum.json',
  'data/market.json', 'data/ads.json', 'data/drift.json', 'data/replies.json', 'data/uplink.json', 'data/far-shore.json',
  'assets/logos/tidal.svg', 'assets/logos/folded.svg',
  'assets/fonts/fraunces-latin-700-normal.woff2', 'assets/fonts/fraunces-latin-900-italic.woff2',
  'assets/fonts/courier-prime-latin-400-normal.woff2', 'assets/fonts/courier-prime-latin-700-normal.woff2',
  'assets/icons/icon-192.png', 'assets/icons/favicon-32.png', 'assets/icons/favicon-64.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL)
      // one missing file shouldn't stop the app installing, so each is added on its own
      .then(c => Promise.all(SHELL_FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('intergram-') && k !== SHELL && k !== MEDIA).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch {
    const saved = await cache.match(request, { ignoreSearch: true });
    if (saved) return saved;
    if (request.mode === 'navigate') return (await cache.match('index.html')) || (await cache.match('./'));
    throw new Error('offline');
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MEDIA_MAX; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request) {
  const cache = await caches.open(MEDIA);
  const saved = await cache.match(request);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok && fresh.status === 200) { await cache.put(request, fresh.clone()); trim(cache); }
  return fresh;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  // videos stream in pieces; leave those to the browser
  if (req.headers.has('range') || /\.(mp4|webm|mov)$/i.test(u.pathname)) return;
  if (/\/media\/|\/assets\/fonts\/|\.(webp|jpe?g|png|avif|woff2)$/i.test(u.pathname)) {
    event.respondWith(cacheFirst(req));
  } else {
    event.respondWith(networkFirst(req));
  }
});
