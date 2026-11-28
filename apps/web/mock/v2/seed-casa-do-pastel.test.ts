import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyScenario, now } from "../state";
import { SEED_MEDIA } from "../media";
import { guestMenu, validateCatalogue } from "./menu";
import { PASTEL_CATEGORY_IDS, PASTEL_MEDIA } from "./seed-casa-do-pastel";
import { v2 } from "./state";

describe("A Casa do Pastel demo menu (MOCK_MENU unset)", () => {
  beforeEach(() => {
    delete process.env.MOCK_MENU;
    applyScenario("afternoon");
  });
  afterEach(() => {
    process.env.MOCK_MENU = "reference";
    applyScenario("afternoon");
  });

  it("passes the validator", () => {
    expect(validateCatalogue(v2().entities, v2().menus, v2().badges)).toEqual([]);
  });

  it("comes before the reference menu in the afternoon menu", () => {
    const menu = guestMenu(now(), "pt-BR")!;
    expect(menu.root.map((l) => l.id)).toEqual([...PASTEL_CATEGORY_IDS, "100", "200", "300"]);
  });

  it("has a photo file for every image it links", () => {
    const menu = guestMenu(now(), "pt-BR")!;
    const files = menu.entities
      .filter((e) => e.type === "IMAGE" && e.id.startsWith("CP-") && !PASTEL_CATEGORY_IDS.includes(e.id))
      .map((e) => ("url" in e ? String(e.url).replace("/media/", "") : ""));
    expect(files).toHaveLength(PASTEL_MEDIA.length);
    for (const file of files) expect(existsSync(fileURLToPath(SEED_MEDIA[file]))).toBe(true);
  });

  it("names the store after the pastelaria", () => {
    expect(v2().store.locationName).toBe("A Casa do Pastel");
  });
});
