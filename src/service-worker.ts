/// <reference lib="webworker" />
import { build, files, prerendered, version } from "$service-worker";

const worker = self as unknown as ServiceWorkerGlobalScope;
const prefix = `simulador:${worker.registration.scope}:`;
const cacheName = `${prefix}${version}`;
const assets = [...new Set([...build, ...files, ...prerendered])].filter(path => !path.endsWith("/sitemap.xml"));
const assetPaths = new Set(assets.map(path => new URL(path, worker.location.origin).pathname));

worker.addEventListener("install", event => {
  // Activation only follows a complete cache. Keep the old worker until its
  // open pages close (or the user taps "Actualizar"), so an update cannot mix two versions.
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
worker.addEventListener("message", event => {
  if ((event.data as { type?: string } | null)?.type === "SKIP_WAITING") {
    void worker.skipWaiting();
  }
});
worker.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    await worker.clients.claim();
  })());
});
function normalizedPath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

function cacheKeysFor(pathname: string, navigation: boolean): string[] {
  const keys = [pathname];
  if (navigation) {
    const normalized = normalizedPath(pathname);
    keys.push(normalized);
    if (normalized === "/") keys.push("/index.html");
    else if (!normalized.endsWith(".html")) {
      keys.push(`${normalized}.html`, `${normalized}/index.html`);
    }
  }
  return [...new Set(keys)];
}

worker.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== worker.location.origin) return;
  const navigation = request.mode === "navigate" || request.destination === "document";
  const keys = cacheKeysFor(url.pathname, navigation);
  if (!navigation && !keys.some(path => assetPaths.has(path))) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    for (const key of keys) {
      if (navigation || assetPaths.has(key)) {
        const saved = await cache.match(key);
        if (saved) return saved;
      }
    }
    try {
      return await fetch(request);
    } catch (error) {
      if (!navigation) throw error;
      for (const fallbackPath of ["/", "/index.html"]) {
        const fallback = await cache.match(fallbackPath);
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
