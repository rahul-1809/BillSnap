// BillSnap lightweight service worker.
// Security rule: NEVER cache private /api/* responses or authenticated HTML pages.

const CACHE_NAME = "billsnap-static-v5";
const STATIC_ASSETS = [
  "/icons/billsnap-favicon-64.png",
  "/icons/billsnap-apple-180.png",
  "/icons/billsnap-192.png",
  "/icons/billsnap-512.png",
  "/brand/billsnap-logo.jpg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API routes or navigation HTML (authenticated data).
  if (
    url.pathname.startsWith("/api/") ||
    request.mode === "navigate" ||
    request.headers.get("accept")?.includes("text/html")
  ) {
    event.respondWith(
      fetch(request).catch(() => {
        if (request.mode === "navigate") {
          return new Response(
            "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Offline — BillSnap</title><style>body{font-family:system-ui,sans-serif;background:#F7F7F5;color:#1B1B1B;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;text-align:center}.card{background:#fff;border:1px solid #EAEAEA;border-radius:14px;padding:32px;max-width:360px}h1{font-size:22px;margin:0 0 8px}p{font-size:14px;color:#575856;margin:0}</style></head><body><main class='card'><h1>You are offline</h1><p>BillSnap requires an active internet connection to securely load and submit company expenses.</p></main></body></html>",
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          );
        }
        return Response.error();
      })
    );
    return;
  }

  // Only cache static brand/icon assets cache-first; everything else network-only.
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
