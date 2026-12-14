
const CACHE_NAME = "elio-v26";

const FILES_TO_CACHE = [
  "/Atlas-ia/",
  "/Atlas-ia/index.html",
  "/Atlas-ia/css/style.css?v=cosmic-glass-v19",
  "/Atlas-ia/css/owner.css",
  "/Atlas-ia/js/metrics.mjs",
  "/Atlas-ia/js/studio-tools.mjs",
  "/Atlas-ia/js/mail.mjs",
  "/Atlas-ia/js/gmail.mjs",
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
      // Safari can refuse storage. Keep the network usable in that case.
      let cache;
      try { cache = await caches.open(CACHE_NAME); } catch {}
      const fallback = async () => {
        if (!cache) return;
        try {
          const stored = allowed && await cache.match(request);
          if (stored) return stored;
          if (request.mode === "navigate") return await cache.match("/Atlas-ia/index.html");
        } catch {}
      };
      try {
        const response = await fetch(request, {cache: "no-cache"});
        if (allowed && !response.redirected) {
          if (response.status === 200 && cache) {
            try { await cache.put(request, response.clone()); } catch {}
          } else if ([502, 503, 504].includes(response.status)) {
            return (await fallback()) || response;
          }
        }
        return response;
      } catch {
        return (await fallback()) || Response.error();
      }
    })()
  );
});
