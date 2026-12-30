const CACHE_NAME = "diptera-shell-v17";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldKeys = keys.filter(
        (key) => key.startsWith("diptera-shell-") && key !== CACHE_NAME,
      );
      await Promise.all(
        oldKeys.map((key) => caches.delete(key)),
      );
      await self.clients.claim();
      if (!oldKeys.length) return;
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      windows.forEach((client) => {
        client.navigate(client.url).catch(() => {});
      });
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match("./");
        const networkPromise = fetch(request)
          .then(async (response) => {
            if (response.ok) await cache.put("./", response.clone());
            return response;
          })
          .catch(() => null);
        if (!cached) return (await networkPromise) || Response.error();
        const network = await Promise.race([
          networkPromise,
          new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
        return network || cached;
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then(async (response) => {
          if (response.ok) await cache.put(request, response.clone());
          return response;
        })
        .catch(() => null);
      return cached || network || Response.error();
    })(),
  );
});
