// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Catalogue } from "@/lib/admin/catalogue";
import { type AdminItem, type Environment, readItem } from "@/lib/admin/catalogue-form";

import { ItemForm, NewItemForm } from "./item-form";

vi.mock("@/app/admin/(panel)/catalogue-actions", () => ({ refreshAdmin: vi.fn(), saveLinks: vi.fn(), deleteEntity: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({}), unstable_rethrow: vi.fn() }));

const environments: Environment[] = [
  { id: "COZINHA", name: "Cozinha", paperColumns: 48, printTickets: false, isDefault: true },
  { id: "BAR", name: "Bar", paperColumns: 32, printTickets: true, isDefault: false },
];

const drink: AdminItem = {
  id: "suco",
  name: "Suco",
  type: "ITEM",
  price: 8,
  available: true,
  links: [],
  environmentIds: ["BAR"],
};

const catalogue = (extra: Partial<Catalogue> = {}): Catalogue => ({
  sections: [],
  items: [drink],
  groups: [],
  swapSells: [],
  images: [],
  badges: [],
  environments,
  ...extra,
});

const asOption: Catalogue["groups"] = [
  { id: "grp", type: "MODIFIERS", name: "Bebida do combo", min: 0, max: 1, modifierType: "MODI", links: [{ type: "ITEM", id: "suco" }] },
];
const inCategory: Catalogue["sections"] = [
  { id: "cat", type: "CATEGORY", name: "Bebidas", available: true, links: [{ type: "ITEM", id: "suco" }] },
];

/** What the rendered item form would post. */
function posted(node: React.ReactElement): FormData {
  const { container } = render(node);
  return new FormData(container.querySelector("form")!);
}

describe("item forms: the Ambientes card (contract 2.6.0)", () => {
  it("ticks Cozinha, the default, on a new item", () => {
    const form = posted(<NewItemForm catalogue={catalogue()} />);

    expect(form.has("environmentCard")).toBe(true);
    expect(form.getAll("environmentIds")).toEqual(["COZINHA"]);
    expect(screen.getByText("Só a equipe vê: define em quais comandas o produto sai.")).toBeDefined();
  });

  it("ticks what a saved product has", () => {
    const form = posted(<ItemForm item={drink} catalogue={catalogue()} />);

    expect(form.getAll("environmentIds")).toEqual(["BAR"]);
  });

  it("ticks Cozinha on a saved product that says nothing", () => {
    const { environmentIds: _, ...silent } = drink;

    const form = posted(<ItemForm item={silent as AdminItem} catalogue={catalogue()} />);

    expect(form.getAll("environmentIds")).toEqual(["COZINHA"]);
  });

  it("shows the card for an option that is also sold alone in a category", () => {
    const form = posted(<ItemForm item={drink} catalogue={catalogue({ groups: asOption, sections: inCategory })} />);

    expect(form.getAll("environmentIds")).toEqual(["BAR"]);
  });

  it("has no card for an option in no category, and saving it keeps its environments", () => {
    const form = posted(<ItemForm item={drink} catalogue={catalogue({ groups: asOption })} />);

    expect(form.has("environmentCard")).toBe(false);
    expect(form.has("environmentIds")).toBe(false);
    expect(readItem(form, drink).environmentIds).toEqual(["BAR"]);
  });

  it("has no card where environments are not served, and saving keeps them", () => {
    const unserved = catalogue({ environments: [] });

    const form = posted(<ItemForm item={drink} catalogue={unserved} />);

    expect(form.has("environmentCard")).toBe(false);
    expect(readItem(form, drink).environmentIds).toEqual(["BAR"]);
    expect(posted(<NewItemForm catalogue={unserved} />).has("environmentCard")).toBe(false);
  });
});
