import { describe, expect, it } from "vitest";

import type { Section } from "./catalogue-form";
import { placesOf, sectionChanges, sectionIdsOf } from "./item-sections";

const section = (id: string, links: Array<{ type: string; id: string }>): Section =>
  ({ id, type: "CATEGORY", name: id, available: true, links, availableHours: [] }) as unknown as Section;

const sections = [
  section("pasteis", [{ type: "IMAGE", id: "img-1" }, { type: "ITEM", id: "carne" }]),
  section("bebidas", [{ type: "ITEM", id: "cafe" }]),
  section("doces", []),
];

describe("sectionIdsOf (COM-188)", () => {
  it("lists the sections that show the item, not the picture", () => {
    expect(sectionIdsOf(sections, { id: "carne", type: "ITEM" })).toEqual(["pasteis"]);
    expect(sectionIdsOf(sections, { id: "img-1", type: "ITEM" })).toEqual([]);
    expect(sectionIdsOf(sections, { id: "nada", type: "ITEM" })).toEqual([]);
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

describe("an item and a subcategory with the same id (COM-190)", () => {
  const twins = [section("lanches", [{ type: "CATEGORY", id: "100" }]), section("doces", [{ type: "ITEM", id: "100" }])];

  it("only the item's own links count", () => {
    expect(sectionIdsOf(twins, { id: "100", type: "ITEM" })).toEqual(["doces"]);
    expect(sectionChanges(twins, { id: "100", type: "ITEM" }, new Set(["doces"]))).toEqual([]);
  });
});

describe("placesOf (COM-191)", () => {
  const catalogue = {
    sections: [section("pasteis", [{ type: "ITEM", id: "S" }]), section("outra", [{ type: "CATEGORY", id: "P" }])],
    items: [{ id: "CAFE", type: "SIZED_ITEM", name: "Café", links: [{ type: "ITEM", id: "P" }] }],
    groups: [{ id: "G1", type: "MODIFIERS", name: "Extras", links: [{ type: "ITEM", id: "X" }] }],
    swapSells: [{ id: "T1", type: "SWAP_SELL", name: "Troca do dia", links: [{ type: "ITEM", id: "P" }] }],
  } as unknown as Parameters<typeof placesOf>[0];

  it("finds a size in its sized item and a swap sell, not a subcategory with the same id", () => {
    expect(placesOf(catalogue, { id: "P", type: "ITEM" })).toEqual([
      { key: "SIZED_ITEM:CAFE", label: "Tamanho de · Café", href: "/admin/itens/CAFE" },
      { key: "SWAP_SELL:T1", label: "Oferta de troca · Troca do dia", href: "/admin/selos" },
    ]);
  });

  it("links a category so it opens there, and a group to its page", () => {
    expect(placesOf(catalogue, { id: "S", type: "ITEM" })).toEqual([
      { key: "CATEGORY:pasteis", label: "Categoria · pasteis", href: "/admin/categorias?abrir=pasteis#pasteis" },
    ]);
    expect(placesOf(catalogue, { id: "X", type: "ITEM" })).toEqual([
      { key: "MODIFIERS:G1", label: "Grupo · Extras", href: "/admin/grupos/G1" },
    ]);
  });

  it("is empty for an item no one uses", () => {
    expect(placesOf(catalogue, { id: "NADA", type: "ITEM" })).toEqual([]);
  });
});
