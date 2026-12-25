import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import manifest from "./manifest";

const WEB_ROOT = path.resolve(import.meta.dirname, "../..");

describe("manifest and app icons", () => {
  it("declares any and maskable PWA icons that exist under public/", () => {
    const icons = manifest().icons ?? [];

    expect(icons).toHaveLength(4);
    expect(icons.map((icon) => `${icon.sizes}:${icon.purpose}`)).toEqual([
      "192x192:any",
      "512x512:any",
      "192x192:maskable",
      "512x512:maskable",
    ]);

    for (const icon of icons) {
      expect(icon.type).toBe("image/png");
      expect(icon.src.startsWith("/icons/")).toBe(true);
      expect(existsSync(path.join(WEB_ROOT, "public", icon.src))).toBe(true);
    }
  });

  it("includes App Router metadata icons", () => {
    for (const filename of ["favicon.ico", "icon.png", "apple-icon.png"]) {
      expect(existsSync(path.join(import.meta.dirname, filename))).toBe(true);
    }
  });
});
