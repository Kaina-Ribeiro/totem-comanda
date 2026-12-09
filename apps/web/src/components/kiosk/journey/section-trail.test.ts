import { describe, expect, it } from "vitest";

import type { Section } from "@/lib/kiosk/menu-graph";

import { resolveTrail } from "./section-trail";
import { deepMenu } from "./test-journey";

const ids = (trail: Section[]) => trail.map((s) => s.id);

describe("resolveTrail (subcategories, COM-202)", () => {
  it("an empty path is the first category", () => {
    expect(ids(resolveTrail(deepMenu, []))).toEqual(["A"]);
  });

  it("follows the path down any number of levels", () => {
    expect(ids(resolveTrail(deepMenu, ["A", "B"]))).toEqual(["A", "B"]);
    expect(ids(resolveTrail(deepMenu, ["A", "B", "C"]))).toEqual(["A", "B", "C"]);
    expect(ids(resolveTrail(deepMenu, ["E"]))).toEqual(["E"]);
  });

  it("cuts the trail at the first id that no longer resolves", () => {
    expect(ids(resolveTrail(deepMenu, ["A", "gone", "C"]))).toEqual(["A"]);
    // C is under B, not under D.
    expect(ids(resolveTrail(deepMenu, ["A", "D", "C"]))).toEqual(["A", "D"]);
  });

  it("falls back to the first category when the top one is gone", () => {
    expect(ids(resolveTrail(deepMenu, ["gone", "B"]))).toEqual(["A"]);
  });

  it("is empty for a menu with no categories", () => {
    expect(resolveTrail({ ...deepMenu, sections: [] }, ["A"])).toEqual([]);
  });
});
