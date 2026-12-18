const root = self.registration.scope;
const prefix = "shape-bank-040:" + root + ":";
const version = prefix + revision;
const paths = Object.keys(files).map((f) => new URL(f, root).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      try {
        for (const [file, hash] of Object.entries(files)) {
          const url = new URL(file, root);
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw Error(file);
          const digest = await crypto.subtle.digest(
            "SHA-256",
            await response.clone().arrayBuffer(),
          );
          if (
            Array.from(new Uint8Array(digest), (n) =>
              n.toString(16).padStart(2, "0"),
            ).join("") !== hash
          )
            throw Error("Version mismatch " + file);
          await cache.put(url, response);
        }
      } catch (err) {
        await caches.delete(version);
        throw err;
      }
    })(),
  ),
);
// No skipWaiting. Existing clients stay on their complete release.
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== version) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("message", (e) => {
  if (e.data === "check")
    e.waitUntil(
      (async () => {
        const cache = await caches.open(version),
          stored = new Set((await cache.keys()).map((r) => r.url));
        e.source?.postMessage({
          type: "availability",
          ready: paths.every((u) => stored.has(u)),
        });
      })(),
    );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(root)) return;
  u.search = "";
  u.hash = "";
  const url = u.href === root ? root + "index.html" : u.href;
  if (!paths.includes(url)) return;
  e.respondWith(
    (async () => {
      const cached = await (await caches.open(version)).match(url);
      if (cached) return cached;
      const response = await fetch(url, { cache: "no-store" });
      const digest = await crypto.subtle.digest(
        "SHA-256",
        await response.clone().arrayBuffer(),
      );
      if (
        !response.ok ||
        Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("") !== files[url.slice(root.length)]
      )
        return Response.error();
      await (await caches.open(version)).put(url, response.clone());
      return response;
    })(),
  );
});
