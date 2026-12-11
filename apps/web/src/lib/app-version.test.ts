import { describe, expect, it } from "vitest";

import packageJson from "../../package.json";

import { appVersion } from "./app-version";

describe("appVersion", () => {
  it("reports the deployed tag the release kit sets, over a stale build commit", () => {
    expect(appVersion({ APP_VERSION: "v0.12.3-rc", GIT_SHA: "9b00f90aaaaaaa" })).toBe("v0.12.3-rc");
  });

  it("falls back to the package version plus the build commit", () => {
    expect(appVersion({ GIT_SHA: "3f9c2a1bcdef" })).toBe(`${packageJson.version}+3f9c2a1`);
  });

  it("says dev with neither, and ignores blank values", () => {
    expect(appVersion({ APP_VERSION: " ", GIT_SHA: "" })).toBe(`${packageJson.version}+dev`);
  });
});
