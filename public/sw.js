// Service worker mínimo (§31): hace instalable la PWA y sirve una
// respuesta básica si la red falla en una navegación. La app es
// dinámica y protegida por auth, así que no cacheamos datos.

const OFFLINE_MESSAGE = "<h1>Sin conexión</h1><p>Alfred necesita internet para funcionar.</p>";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  event.respondWith(
    fetch(request).catch(() => {
      if (request.mode === "navigate") {
        return new Response(OFFLINE_MESSAGE, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      return Response.error();
    })
  );
});
