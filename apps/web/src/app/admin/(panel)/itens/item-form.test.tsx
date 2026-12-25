// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Catalogue } from "@/lib/admin/catalogue";
import { type AdminItem, type Environment, readItem } from "@/lib/admin/catalogue-form";

import { ItemForm, NewItemForm } from "./item-form";

vi.mock("@/app/admin/(panel)/catalogue-actions", () => ({ refreshAdmin: vi.fn(), saveLinks: vi.fn(), deleteEntity: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({}), unstable_rethrow: vi.fn() }));
vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));
// A submitted form runs the real save, which reads the catalogue first.
vi.mock("@/lib/admin/catalogue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/catalogue")>()),
  loadCatalogue: async () => catalogue(),
}));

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

  it.each([
    ["the default", ["COZINHA"]],
    ["nothing", undefined],
  ])("has no card for an option in no category that lists %s, and saving it keeps that", (_, environmentIds) => {
    const option = { ...drink, environmentIds };

    const form = posted(<ItemForm item={option} catalogue={catalogue({ groups: asOption })} />);

    expect(form.has("environmentCard")).toBe(false);
    expect(form.has("environmentIds")).toBe(false);
    expect(readItem(form, option).environmentIds).toEqual(environmentIds);
  });

  it("shows the card for an option in no category that still lists another environment, so it can be unticked", () => {
    const form = posted(<ItemForm item={drink} catalogue={catalogue({ groups: asOption })} />);

    expect(form.has("environmentCard")).toBe(true);
    expect(form.getAll("environmentIds")).toEqual(["BAR"]);
  });

  it("ticks both on an option in no category that lists the default and another one", () => {
    const option = { ...drink, environmentIds: ["COZINHA", "BAR"] };

    const form = posted(<ItemForm item={option} catalogue={catalogue({ groups: asOption })} />);

    expect(form.getAll("environmentIds")).toEqual(["COZINHA", "BAR"]);
  });

  it("names the check list and describes it with its hint", () => {
    posted(<NewItemForm catalogue={catalogue()} />);

    const group = screen.getByRole("group", { name: "Ambientes", description: /Só a equipe vê/ });

    expect(within(group).getAllByRole("checkbox")).toHaveLength(2);
  });

  it("says next to the card what a refused save needs", async () => {
    const user = userEvent.setup();
    posted(<NewItemForm catalogue={catalogue()} />);
    await user.type(screen.getByLabelText("Nome (PT)"), "Suco");
    await user.type(screen.getByLabelText(/^Preço \(R\$\)/), "8");
    await user.click(screen.getByLabelText("Cozinha"));

    await user.click(screen.getByRole("button", { name: "Criar item" }));

    await screen.findByText("Marque pelo menos um ambiente.");
    expect(screen.getByRole("group", { name: "Ambientes", description: /Marque pelo menos um ambiente\./ })).toBeDefined();
  });

  it("has no card where environments are not served, and saving keeps them", () => {
    const unserved = catalogue({ environments: [] });

    const form = posted(<ItemForm item={drink} catalogue={unserved} />);

    expect(form.has("environmentCard")).toBe(false);
    expect(readItem(form, drink).environmentIds).toEqual(["BAR"]);
    expect(posted(<NewItemForm catalogue={unserved} />).has("environmentCard")).toBe(false);
  });
});
