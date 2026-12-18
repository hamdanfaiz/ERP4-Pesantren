// Only public build assets and the explicit public runtime configuration are cached.
export function offlineWorkerSource(version: string, assets: string[], configKeys: readonly string[]) {
  return `
const CACHE = "erp4-shell-" + ${JSON.stringify(version)};
const ASSETS = ${JSON.stringify(assets)};
const CONFIG_KEYS = ${JSON.stringify(configKeys)};
const CONFIG = "/runtime-config.json";
async function configResponse(response) {
  if (!response.ok) throw new Error("Configuration unavailable");
  const raw = await response.clone().json();
  const safe = Object.fromEntries(CONFIG_KEYS.map(k => [k, typeof raw[k] === "string" ? raw[k] : ""]));
  return new Response(JSON.stringify(safe), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    const config = await configResponse(await fetch(CONFIG, { cache: "no-store", credentials: "same-origin" }));
    await cache.put(CONFIG, config);
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("erp4-shell-") && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === CONFIG && !url.search) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (response.status >= 500) throw new Error("Unavailable");
        if (!response.ok) return response;
        await cache.put(CONFIG, await configResponse(response));
        return response;
      } catch {
        return (await cache.match(CONFIG)) || new Response("{}", { status: 503 });
      }
    })());
  } else if (request.mode === "navigate" && url.pathname === "/" && !url.search) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { signal: AbortSignal.timeout(8000) });
        if (response.status < 500) return response;
      } catch {}
      return (await (await caches.open(CACHE)).match("/index.html")) || Response.error();
    })());
  } else if (!url.search && ASSETS.includes(url.pathname)) {
    event.respondWith((async () => (await (await caches.open(CACHE)).match(request)) || fetch(request))());
  }
});
`;
}
