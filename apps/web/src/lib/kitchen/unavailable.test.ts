import { describe, expect, it } from "vitest";

import type { components } from "@/lib/core-api";

import { mergeUnavailable, unavailableIds } from "./unavailable";

type MenuResponse = components["schemas"]["MenuResponse"];

const menu = (entities: unknown[]): MenuResponse =>
  ({ root: [], entities, menuId: "mnu-1", validUntil: null, badges: [] }) as unknown as MenuResponse;

describe("unavailableIds (COM-100)", () => {
  it("lists the products and options the menu sends with available: false", () => {
    const ids = unavailableIds(
      menu([
        { id: "it-carne", name: "Pastel de Carne", type: "ITEM", links: [], available: false },
        { id: "it-queijo", name: "Pastel de Queijo", type: "ITEM", links: [], available: true },
        { id: "op-catupiry", name: "Catupiry", type: "ITEM", links: [], available: false },
        { id: "sz-caldo", name: "Caldo de cana", type: "SIZED_ITEM", links: [], available: false },
        { id: "cb-combo", name: "Combo", type: "COMBO_MEAL", links: [], available: false },
        { id: "it-coxinha", name: "Coxinha", type: "ITEM", links: [] },
      ]),
    );
    expect(ids).toEqual(["it-carne", "op-catupiry", "sz-caldo", "cb-combo"]);
  });

  it("leaves out a section hidden by its hours: it is not something the kitchen ran out of", () => {
    const ids = unavailableIds(
      menu([{ id: "sec-almoco", name: "Almoço", type: "CATEGORY", links: [], available: false }]),
    );
    expect(ids).toEqual([]);
  });
});

describe("mergeUnavailable (COM-100)", () => {
  it("takes the Core API's list: what came back elsewhere is no longer marked", () => {
    const next = mergeUnavailable(new Set(["a", "b"]), ["b", "c"], new Map(), 1_000);
    expect([...next].sort()).toEqual(["b", "c"]);
  });

  it("keeps a mark this tablet made after the read left, which the answer may not have seen", () => {
    const changes = new Map([
      ["a", 1_500],
      ["b", 1_600],
    ]);
    // "a" marked and "b" brought back on this tablet while the read was on its way.
    const next = mergeUnavailable(new Set(["a"]), ["b"], changes, 1_000);
    expect([...next].sort()).toEqual(["a"]);
  });

  it("trusts the Core API over a mark made before the read left", () => {
    const next = mergeUnavailable(new Set(["a"]), [], new Map([["a", 900]]), 1_000);
    expect([...next]).toEqual([]);
  });
});
