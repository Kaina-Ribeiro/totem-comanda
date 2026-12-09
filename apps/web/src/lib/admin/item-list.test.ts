import { describe, expect, it } from "vitest";

import { itemFilter, matchesItem } from "./item-list";

const pao = { name: "Pão de queijo", available: true };
const cafe = { name: "Café", available: false };

describe("itemFilter (COM-188)", () => {
  it("accepts the three filters and falls back to Todos", () => {
    expect(itemFilter("indisponiveis")).toBe("indisponiveis");
    expect(itemFilter("sem-categoria")).toBe("sem-categoria");
    expect(itemFilter("qualquer")).toBe("todos");
    expect(itemFilter(undefined)).toBe("todos");
  });
});

describe("matchesItem (COM-188)", () => {
  const all = { query: "", filter: "todos" as const, inCategory: true };

  it("lists everything with no search and the Todos filter", () => {
    expect(matchesItem(pao, all)).toBe(true);
    expect(matchesItem(cafe, all)).toBe(true);
  });

  it("finds by name, ignoring case and accents", () => {
    expect(matchesItem(pao, { ...all, query: "PAO" })).toBe(true);
    expect(matchesItem(pao, { ...all, query: "queijo" })).toBe(true);
    expect(matchesItem(cafe, { ...all, query: "queijo" })).toBe(false);
  });

  it("filters the unavailable ones", () => {
    expect(matchesItem(cafe, { ...all, filter: "indisponiveis" })).toBe(true);
    expect(matchesItem(pao, { ...all, filter: "indisponiveis" })).toBe(false);
  });

  it("filters the items in no category", () => {
    expect(matchesItem(pao, { ...all, filter: "sem-categoria", inCategory: false })).toBe(true);
    expect(matchesItem(pao, { ...all, filter: "sem-categoria", inCategory: true })).toBe(false);
  });

  it("applies the search and the filter together", () => {
    expect(matchesItem(cafe, { query: "caf", filter: "indisponiveis", inCategory: true })).toBe(true);
    expect(matchesItem(cafe, { query: "pão", filter: "indisponiveis", inCategory: true })).toBe(false);
  });
});
