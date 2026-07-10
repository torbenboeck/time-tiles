/* Time Tiles service worker — cache-first PWA app shell, modeled on bunnys-math-quest.
   SCAFFOLD (T-024 prep): hand-written for now. The precache list references the CURRENT
   art/ asset layout — only icons + brand logos, NOT card art, so the T-051 per-pool card
   reorg (art/cards/<id>.png -> art/cards/<pool>/<id>.png) did not touch these paths. The
   series-convention art/ -> assets/ rename (T-056) still must update them, and a follow-up
   moves this file's generation into build.mjs so CACHE/PRECACHE can never drift from
   package.json + the shipped asset tree (math-quest parity). Bump CACHE on every release
   until that lands. */
const CACHE = "tt-0.1.0";
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "art/icons/icon-192.png",
  "art/icons/icon-512.png",
  "art/icons/icon-maskable-512.png",
  "art/icons/apple-touch-icon.png",
  "art/brand/bluestar-logo-on-dark.png",
  "art/brand/bluestar-logo-on-dark-menu.png",
  "art/brand/bluestar-logo-on-dark-splash.png"
];

self.addEventListener("install", (e) => {
  // addAll is atomic: if any shell file 404s the install fails, so keep PRECACHE to files
  // that always ship. Card art is cached lazily on first play by the fetch handler below.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("tt-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || fetch(e.request).then((resp) => {
        // Runtime-cache same-origin GETs (card art loaded on demand). Quota/eviction errors
        // must never surface to the page.
        if (resp && resp.ok && new URL(e.request.url).origin === self.location.origin) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return resp;
      }))
      .catch(() => (e.request.mode === "navigate" ? caches.match("./") : Response.error()))
  );
});
