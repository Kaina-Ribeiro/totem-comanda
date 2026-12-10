/**
 * A request for a live screen: a page load, or the RSC payload of a refresh or
 * navigation inside the app. The service worker sends it to the network only.
 *
 * Serwist's defaultCache keeps these (NetworkFirst, caches `others` and
 * `pages-rsc`) and answers with the old copy when the server is down: a kiosk or
 * kitchen reloaded then showed yesterday's screen, the kitchen with orders long
 * gone, instead of "Temporariamente offline" (COM-10). Without a copy a page load
 * falls back to the precached /~offline, and a refresh fails, so Next.js's
 * useOffline() puts up the offline overlay.
 */
export function isLiveRequest({
  request,
  sameOrigin,
}: {
  request: Pick<Request, "mode" | "headers">;
  sameOrigin: boolean;
}): boolean {
  return sameOrigin && (request.mode === "navigate" || request.headers.get("RSC") === "1");
}
