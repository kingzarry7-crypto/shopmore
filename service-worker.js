"use strict";
const CACHE_NAME = "shopmore-pwa-v33-owner-logo-icons";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/assets/shop-more-mark.svg",
  "/assets/shop-more-icon-192.png",
  "/assets/shop-more-icon-512.png",
  "/assets/shop-more-icon-maskable-512.png",
  "/assets/shop-more-logo-source.jpg",
  "/assets/inbox.js"
];
self.addEventListener("message", event => {
  if (event.data && event.data.type === "SHOPMORE_ACTIVATE_UPDATE") self.skipWaiting();
});
self.addEventListener("install", event => {
  // Cache the shell resources independently. addAll() is atomic: one missing
  // or temporarily unavailable asset would otherwise abort the whole worker
  // install and prevent Chrome from considering the site installable.
  event.waitUntil(caches.open(CACHE_NAME).then(async cache => {
    await Promise.allSettled(APP_SHELL.map(async path => {
      const response = await fetch(path, { cache: "reload" });
      if (!response.ok) throw new Error("App shell asset unavailable: " + path + " (" + response.status + ")");
      await cache.put(path, response);
    }));
  }).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("shopmore-pwa-") && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/api" || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) {
        // Never let a product page overwrite the cached homepage shell.
        const cacheKey = (url.pathname === "/" || url.pathname === "/index.html") ? "/" : request;
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(cacheKey, copy)).catch(() => {});
        return response;
      }
      // Recover clean product routes when the edge returns a 404, including
      // Safari/iPad Home Screen launches. The SPA reads the product slug from
      // the URL and loads the product feed before rendering the detail page.
      if (response.status === 404 && /^\/product\/[^/]+\/?$/.test(url.pathname)) {
        const cachedHome = await caches.match("/");
        if (cachedHome) return cachedHome;
      }
      return response;
    }).catch(async () => {
      const cachedPage = await caches.match(request);
      if (cachedPage) return cachedPage;
      const cachedHome = await caches.match("/");
      if (cachedHome) return cachedHome;
      return new Response("ShopMore is temporarily offline. Please reconnect and try again.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }));
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest") {
    // Network-first: never let a stale cached stylesheet or script override a release.
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); }
      return response;
    }).catch(() => caches.match(request)));
  }
});
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  const title = data.title || "ShopMore";
  const options = {
    body: data.body || "You have a new message.",
    icon: "/assets/shop-more-icon-512.png",
    badge: "/assets/shop-more-icon-512.png",
    tag: data.tag || "shopmore-message",
    renotify: true,
    vibrate: [180, 90, 180],
    data: { url: data.url || "/#/account/inbox" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || "/#/account", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(windowClients => {
    for (const client of windowClients) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        client.navigate(target);
        return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});