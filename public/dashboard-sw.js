// Solo shell pubblica e asset Next con hash. Nessuna risposta API o RSC.
const cacheName = "taskly-shell-v1";
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("message", event => {
  if (event.data !== "cache-dashboard") return;
  event.waitUntil((async () => {
    const shell = await fetch("/dashboard", { credentials: "omit", cache: "reload" });
    if (!shell.ok || shell.redirected || !shell.headers.get("content-type")?.includes("text/html")) return;
    const cache = await caches.open(cacheName);
    const html = await shell.clone().text();
    const urls = [...new Set(Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g), m => m[1].replaceAll("&amp;", "&")))];
    await Promise.all(urls.map(async path => {
      if (!await cache.match(path)) await cache.add(new Request(path, { credentials: "omit" }));
    }));
    await cache.put("/dashboard", shell);
    const used = new Set(urls.map(path => new URL(path, self.location.origin).href));
    for (const key of await cache.keys()) {
      if (new URL(key.url).pathname.startsWith("/_next/static/") && !used.has(key.url)) await cache.delete(key);
    }
  })().catch(() => {}));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const dashboard = request.mode === "navigate" && url.pathname === "/dashboard";
  if (!dashboard && !url.pathname.startsWith("/_next/static/")) return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(dashboard ? "/dashboard" : request)) || Response.error();
  }));
});
