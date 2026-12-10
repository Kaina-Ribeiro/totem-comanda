import { describe, expect, it } from "vitest";

import { isLiveRequest } from "./live-request";

const request = (mode: RequestMode, headers: Record<string, string> = {}) => ({
  mode,
  headers: new Headers(headers),
});

describe("isLiveRequest (COM-10)", () => {
  it("is a page load: the service worker must not answer it with an old copy", () => {
    expect(isLiveRequest({ request: request("navigate"), sameOrigin: true })).toBe(true);
  });

  it("is a refresh or navigation inside the app (RSC payload), prefetch included", () => {
    expect(isLiveRequest({ request: request("cors", { RSC: "1" }), sameOrigin: true })).toBe(true);
    expect(
      isLiveRequest({ request: request("cors", { RSC: "1", "Next-Router-Prefetch": "1" }), sameOrigin: true }),
    ).toBe(true);
  });

  it("leaves photos, fonts and scripts to the caches", () => {
    expect(isLiveRequest({ request: request("no-cors"), sameOrigin: true })).toBe(false);
    expect(isLiveRequest({ request: request("cors"), sameOrigin: true })).toBe(false);
  });

  it("leaves other sites alone", () => {
    expect(isLiveRequest({ request: request("navigate"), sameOrigin: false })).toBe(false);
  });
});
