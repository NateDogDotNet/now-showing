// Service worker: precaches the app shell so the display starts with no network.
// Plex traffic is never intercepted — posters are cached by the page itself (poster-cache.js).
//
// Bump VERSION whenever any file in SHELL changes so clients pick up the update.
const VERSION = '2.5.3';
const SHELL_CACHE = `shell-${VERSION}`;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/captions.css',
  'css/info-caption.css',
  'css/transitions.css',
  'css/qr.css',
  'css/seasons.css',
  'js/main.js',
  'js/artwork.js',
  'js/backoff.js',
  'js/brightness.js',
  'js/brightness-timer.js',
  'js/captions.js',
  'js/crop.js',
  'js/display.js',
  'js/duration.js',
  'js/engine.js',
  'js/fill.js',
  'js/frame-choice.js',
  'js/frames.js',
  'js/helper.js',
  'js/info-caption.js',
  'js/kiosk.js',
  'js/layout.js',
  'js/limit-schedule.js',
  'js/on-this-day.js',
  'js/pin-gate.js',
  'js/play-now.js',
  'js/position.js',
  'js/poster-cache.js',
  'js/poster-pin.js',
  'js/profiles.js',
  'js/qr.js',
  'js/qr-encode.js',
  'js/ratings.js',
  'js/reload.js',
  'js/schedule.js',
  'js/seasons.js',
  'js/selection.js',
  'js/settings.js',
  'js/settings-ui.js',
  'js/shortcuts.js',
  'js/sleep.js',
  'js/sleep-control.js',
  'js/sources/emby.js',
  'js/sources/errors.js',
  'js/sources/http.js',
  'js/sources/index.js',
  'js/sources/jellyfin.js',
  'js/sources/plex.js',
  'js/sources/tmdb.js',
  'js/transitions.js',
  'js/tv-power.js',
  'js/util.js',
  'js/weighting.js',
  'assets/frames/marquee.png',
  'assets/frames/marquee-narrow.png',
  'assets/frames/marquee-glow.png',
  'assets/frames/deco.svg',
  'assets/frames/minimal.svg',
  'assets/frames/neon.svg',
  'assets/frames/drive-in.svg',
  'assets/frames/gallery.svg',
  'assets/icons/icon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png',
  'assets/icons/apple-touch-icon.png',
  'assets/tmdb/tmdb-logo.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Plex server, plex.tv: straight to network
  if (url.pathname.endsWith('/config.json')) return; // provisioning file: always fresh
  if (url.pathname.includes('/__helper/')) return; // device helper: live status, never cached

  // Navigations: network first so a redeploy shows up, falling back to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('index.html', { ignoreSearch: true })),
    );
    return;
  }

  // A request that asks for no cache at all (the daily-reload probe, `fetch('index.html', { cache: 'no-store' })`) goes
  // straight to the network: answered from the shell cache it could never fail, which is the whole point of the probe.
  if (request.cache === 'no-store') return;

  // Everything else from our origin: cache first, then network (and cache custom frames etc.).
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
          }
          return res;
        }),
    ),
  );
});
