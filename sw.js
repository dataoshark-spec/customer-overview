/* 客戶總覽：只維護自己作用範圍內的版本快取。 */
const SCOPE = self.registration.scope;
const PREFIX = "customer-shell:" + SCOPE + ":";
const BUILD = "20261214AM";
const CACHE = PREFIX + BUILD;
const INDEX = new URL("./index.html", SCOPE).href;
const ASSETS = ["./index.html", "./icon-192.png", "./icon-180.png", "./icon-512.png"]
  .map(path => new URL(path, SCOPE).href);
const SHELL_URLS = new Set(ASSETS);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(url => new Request(url, {cache: "reload"})));
    // A CDN can briefly serve the previous HTML while the new worker is already visible.
    const page = await cache.match(INDEX);
    const html = await page.text();
    const version = /const APP_VERSION\s*=\s*"([^"]+)"/.exec(html);
    if (!version || version[1].replace(/\./g, "") !== BUILD) {
      throw new Error("首頁與離線版本不一致");
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  const key = url.href === SCOPE ? INDEX : url.href;
  if (!SHELL_URLS.has(key)) return;

  event.respondWith((async () => {
    // Only install writes the shell. Late requests from an older tab cannot replace it.
    try {
      const cached = await caches.match(key, {cacheName: CACHE});
      if (cached) return cached;
    } catch {}
    try {
      return await fetch(request);
    } catch {
      if (request.mode === "navigate") {
        return new Response("<!doctype html><meta charset=utf-8><title>離線</title><p>目前離線，請連線後重新開啟客戶總覽。</p>", {
          status: 503, headers: {"Content-Type": "text/html; charset=utf-8"}
        });
      }
      return new Response("Offline", {status: 503, headers: {"Content-Type": "text/plain; charset=utf-8"}});
    }
  })());
});
