import { describe, expect, it } from "vitest";

import type { Section } from "./catalogue-form";
import { sectionChanges, sectionIdsOf } from "./item-sections";

const section = (id: string, links: Array<{ type: string; id: string }>): Section =>
  ({ id, type: "CATEGORY", name: id, available: true, links, availableHours: [] }) as unknown as Section;

const sections = [
  section("pasteis", [{ type: "IMAGE", id: "img-1" }, { type: "ITEM", id: "carne" }]),
  section("bebidas", [{ type: "ITEM", id: "cafe" }]),
  section("doces", []),
];

describe("sectionIdsOf (COM-188)", () => {
  it("lists the sections that show the item, not the picture", () => {
    expect(sectionIdsOf(sections, "carne")).toEqual(["pasteis"]);
    expect(sectionIdsOf(sections, "img-1")).toEqual([]);
    expect(sectionIdsOf(sections, "nada")).toEqual([]);
  });
});

describe("sectionChanges (COM-188)", () => {
  const item = { id: "cafe", type: "ITEM" };

  it("adds the item to a section that lacks it, at the end, keeping the picture", () => {
    const [change] = sectionChanges(sections, { id: "carne", type: "ITEM" }, new Set(["pasteis", "doces"]));
    expect(change.before.id).toBe("doces");
    expect(change.after.links).toEqual([{ type: "ITEM", id: "carne" }]);
  });

  it("takes the item out of a section that has it, and keeps the rest in order", () => {
    const changes = sectionChanges(sections, { id: "carne", type: "ITEM" }, new Set());
    expect(changes).toHaveLength(1);
    expect(changes[0].after.links).toEqual([{ type: "IMAGE", id: "img-1" }]);
  });

  it("returns nothing when every section already has the right state", () => {
    expect(sectionChanges(sections, item, new Set(["bebidas"]))).toEqual([]);
  });

  it("changes only the sections whose state differs", () => {
    const changes = sectionChanges(sections, item, new Set(["bebidas", "pasteis"]));
    expect(changes.map((c) => c.before.id)).toEqual(["pasteis"]);
    expect(changes[0].after.links.map((l) => l.id)).toEqual(["img-1", "carne", "cafe"]);
  });
});
