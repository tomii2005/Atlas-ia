
const CACHE_NAME = "elio-v20";

const FILES_TO_CACHE = [
  "/Atlas-ia/",
  "/Atlas-ia/index.html",
  "/Atlas-ia/css/style.css?v=cosmic-glass-v16",
  "/Atlas-ia/css/owner.css",
  "/Atlas-ia/js/metrics.mjs",
  "/Atlas-ia/js/studio-tools.mjs",
  "/Atlas-ia/js/experience.json",
  "/Atlas-ia/js/pwa.js",
  "/Atlas-ia/manifest.json",
  "/Atlas-ia/assets/elio-background.png",
  "/Atlas-ia/icons/icon-192.png",
  "/Atlas-ia/icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key =>
            key.startsWith("elio-") &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/Atlas-ia/")) return;

  // Never persist sign-in redirects, recovery codes or arbitrary query strings.
  const allowed = FILES_TO_CACHE.includes(url.pathname + url.search);
  if (!allowed && request.mode !== "navigate") return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        const response = await fetch(request, {
          cache: "no-cache"
        });

        if (allowed && response.ok && !response.redirected) {
          try { await cache.put(request, response.clone()); } catch { /* Storage full. Return live response. */ }
        }

        return response;

      } catch (error) {
        const cached = allowed && await cache.match(request);

        if (cached) return cached;

        if (request.mode === "navigate") {
          const fallback = await cache.match(
            "/Atlas-ia/index.html"
          );

          if (fallback) return fallback;
        }

        return Response.error();
      }
    })()
  );
});
