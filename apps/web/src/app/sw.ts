/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, RuntimeCaching, SerwistGlobalConfig } from "serwist";
import { ExpirationPlugin, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";

import { isLiveRequest } from "../lib/offline/live-request";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/**
 * Menu photos (next/image variants), COM-173. A photo this browser has seen is
 * drawn from here at once and refreshed behind the scenes. defaultCache keeps
 * only 64 of them for a day, less than a menu's two variants per product; a
 * kiosk keeps the whole menu for a month, across reloads and deploys.
 */
const photos: RuntimeCaching = {
  matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname === "/_next/image",
  handler: new StaleWhileRevalidate({
    cacheName: "photos",
    plugins: [
      new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: 30 * 24 * 60 * 60, maxAgeFrom: "last-used" }),
    ],
  }),
};

/**
 * The BFF's own routes (kitchen orders and stream, device heartbeat) are live
 * data: never from a cache. defaultCache's `apis` (NetworkFirst) answered a
 * kitchen that lost the server with an old order list as if it were current.
 */
const api: RuntimeCaching = {
  matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/"),
  handler: new NetworkOnly(),
};

/**
 * Pages and their RSC payloads are live screens: never from a cache (COM-10).
 * A page load the server cannot answer gets the precached /~offline screen.
 */
const pages: RuntimeCaching = {
  matcher: isLiveRequest,
  handler: new NetworkOnly(),
};

// defaultCache's own photo cache, replaced by `photos`; `apis` is no longer filled; the
// page copies (`others`, `pages*`) were served as current while the server was down.
const DROPPED_CACHES = ["next-image", "apis", "others", "pages", "pages-rsc", "pages-rsc-prefetch"];
self.addEventListener("activate", (event) =>
  event.waitUntil(Promise.all(DROPPED_CACHES.map((name) => caches.delete(name)))),
);

// Fonts, scripts and seen images come from the cache (defaultCache); pages never
// do, so a page load that cannot reach the server gets the precached offline
// screen. No offline order queue in the MVP. In development nothing is cached.
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching:
    process.env.NODE_ENV === "production" ? [api, pages, photos, ...defaultCache] : defaultCache,
  fallbacks: {
    entries: [
      {
        url: "/~offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();
