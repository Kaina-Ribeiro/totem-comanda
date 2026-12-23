import { describe, expect, it } from "vitest";

import type { AdminItem, Group } from "./catalogue-form";
import { openableGroups, otherGroupsOf, reusableOptions } from "./group-options";

const item = (id: string, name: string, links: AdminItem["links"] = []) =>
  ({ id, name, type: "ITEM", price: 0, available: true, links }) as AdminItem;
const group = (id: string, name: string, options: string[]) =>
  ({ id, name, type: "MODIFIERS", min: 0, max: 1, modifierType: "MODI", links: options.map((o) => ({ type: "ITEM", id: o })) }) as Group;

const items = [
  item("carne", "Carne"),
  item("queijo", "Queijo"),
  item("agua", "Água"),
  item("produto", "Pastel de Carne"),
  item("abre-molhos", "Com molho", [{ type: "MODIFIERS", id: "molhos" }]),
];
const pasteis = group("pasteis", "Escolha o pastel", ["carne", "queijo"]);
const bebidas = group("bebidas", "Escolha a bebida", ["agua", "queijo"]);
const molhos = group("molhos", "Molhos", ["agua"]);
const extras = group("extras", "Extras", ["abre-molhos"]);
const groups = [pasteis, bebidas, molhos, extras];
const names = (list: ReturnType<typeof reusableOptions>) => list.map((g) => [g.name, g.options.map((o) => o.name)]);

describe("reusableOptions (COM-185)", () => {
  it("offers a new group the options of every group, under the group's name, and no menu product", () => {
    expect(names(reusableOptions(null, groups, items))).toEqual([
      ["Escolha a bebida", ["Água", "Queijo"]],
      ["Escolha o pastel", ["Carne", "Queijo"]],
      ["Extras", ["Com molho"]],
      ["Molhos", ["Água"]],
    ]);
  });

  it("leaves out what the group already has, and a group with nothing left to offer", () => {
    expect(names(reusableOptions(bebidas, groups, items))).toEqual([
      ["Escolha o pastel", ["Carne"]],
      ["Extras", ["Com molho"]],
    ]);
  });

  it("leaves out an option that opens this very group (a loop the Core API refuses)", () => {
    expect(names(reusableOptions(molhos, groups, items)).map(([name]) => name)).not.toContain("Extras");
  });
});

describe("otherGroupsOf (COM-185)", () => {
  it("names the other groups that show the same option", () => {
    expect(otherGroupsOf("queijo", pasteis, groups)).toEqual(["Escolha a bebida"]);
    expect(otherGroupsOf("carne", pasteis, groups)).toEqual([]);
  });
});

// itodev has 30 groups called "Adicionais": the select must tell them apart.
describe("openableGroups (COM-215)", () => {
  const extra = (id: string, name: string, price: number) => ({ ...item(id, name), price }) as AdminItem;
  const sold = [extra("m4", "Mussarela", 4), extra("b4", "Bacon", 4), extra("m8", "Mussarela", 8), extra("b8", "Bacon", 8)];
  const small = group("x", "Adicionais", ["m4", "b4"]);
  const large = group("x-grande", "Adicionais", ["m8", "b8"]);

  it("reads each group's name, its options in order and the price they share, sorted by that", () => {
    expect(openableGroups([large, small], sold)).toEqual([
      { id: "x", label: "Adicionais · Mussarela, Bacon · R$\u00a04,00" },
      { id: "x-grande", label: "Adicionais · Mussarela, Bacon · R$\u00a08,00" },
    ]);
  });

  it("gives the lowest and highest price when the options differ, and only the name of an empty group", () => {
    expect(openableGroups([group("mix", "Extras", ["b8", "m4"]), group("empty", "Vazio", [])], sold)).toEqual([
      { id: "mix", label: "Extras · Bacon, Mussarela · R$\u00a04,00 a R$\u00a08,00" },
      { id: "empty", label: "Vazio" },
    ]);
  });

  it("offers no combo part, which cannot be opened, nor the group being edited", () => {
    const part = { ...group("main", "Principal", ["m4"]), type: "COMBO_MAIN" } as Group;
    expect(openableGroups([small, large, part], sold, "x").map((g) => g.id)).toEqual(["x-grande"]);
  });
});
