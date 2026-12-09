import { describe, expect, it } from "vitest";

import { categoryTrail, itemTrail } from "./trail";

const cat = (id: string, name: string, links: Array<[string, string]> = []) => ({
  id,
  name,
  links: links.map(([type, id]) => ({ type, id }) as { type: "ITEM"; id: string }),
});

const sections = [
  cat("pasteis", "Pastéis", [
    ["ITEM", "carne"],
    ["CATEGORY", "doces"],
  ]),
  cat("doces", "Pastéis doces", [["ITEM", "nutella"]]),
  cat("bebidas", "Bebidas", [["ITEM", "caldo"]]),
  cat("solta", "Solta", [["ITEM", "carne"]]),
];
const menus = [
  { id: "manha", name: "Manhã", root: [{ type: "CATEGORY" as const, id: "bebidas" }] },
  { id: "tarde", name: "Tarde", root: [{ type: "CATEGORY" as const, id: "pasteis" }, { type: "CATEGORY" as const, id: "bebidas" }] },
];

describe("categoryTrail (COM-192)", () => {
  it("goes from the menu down, through a parent category", () => {
    expect(categoryTrail(sections, menus, "doces")).toEqual([
      { label: "Cardápios", href: "/admin/cardapios" },
      { label: "Tarde", href: "/admin/cardapios?cardapio=tarde" },
      { label: "Pastéis", href: "/admin/categorias/pasteis?cardapio=tarde" },
      { label: "Pastéis doces", href: null },
    ]);
  });

  it("follows the menu it was opened from, else the first that shows it", () => {
    expect(categoryTrail(sections, menus, "bebidas", "tarde")[1].label).toBe("Tarde");
    expect(categoryTrail(sections, menus, "bebidas")[1].label).toBe("Manhã");
  });

  it("falls back to Categorias when no menu shows it", () => {
    expect(categoryTrail(sections, menus, "solta")).toEqual([
      { label: "Categorias", href: "/admin/categorias" },
      { label: "Solta", href: null },
    ]);
  });
});

describe("itemTrail (COM-192)", () => {
  const item = (id: string, name: string) => ({ id, type: "ITEM", name });

  it("goes through the category it was opened from", () => {
    expect(itemTrail(sections, menus, item("carne", "Pastel de carne"), { sectionId: "solta" })).toEqual([
      { label: "Categorias", href: "/admin/categorias" },
      { label: "Solta", href: "/admin/categorias/solta" },
      { label: "Pastel de carne", href: null },
    ]);
  });

  it("else through a category a menu shows", () => {
    expect(itemTrail(sections, menus, item("carne", "Pastel de carne")).map((c) => c.label)).toEqual([
      "Cardápios",
      "Tarde",
      "Pastéis",
      "Pastel de carne",
    ]);
  });

  it("is Itens › name when no category holds it", () => {
    expect(itemTrail(sections, menus, item("queijo-extra", "Queijo extra"))).toEqual([
      { label: "Itens", href: "/admin/itens" },
      { label: "Queijo extra", href: null },
    ]);
  });
});
