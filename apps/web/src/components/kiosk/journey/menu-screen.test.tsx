// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type JourneyAction, journeyReducer } from "./journey-state";
import { MenuScreen } from "./menu-screen";
import { journeyAt, line, menu, menuWithSection, pricedAt, strings } from "./test-journey";

function renderMenu(journey = journeyAt(), onSwitchOrderType?: () => void) {
  const on = { onOpenProduct: vi.fn(), onAddProduct: vi.fn(), onOpenSubsection: vi.fn(), onSectionBack: vi.fn() };
  render(
    <MenuScreen
      brand="Padaria Teste"
      journey={journey}
      strings={strings}
      onPickSection={vi.fn()}
      {...on}
      onOpenBasket={vi.fn()}
      onCancel={vi.fn()}
      onSwitchOrderType={onSwitchOrderType}
    />,
  );
  return on;
}

const rail = () => screen.getByRole("navigation", { name: "Categorias" });
const main = () => screen.getByRole("main");
/** The colours the prototype rotated through the categories (gone in COM-202). */
const OLD_TINTS = ["bg-butter", "bg-wheat", "bg-sage", "bg-oat"];
const withTint = (root: HTMLElement) =>
  [root, ...root.querySelectorAll("*")].filter((el) => OLD_TINTS.some((tint) => el.classList.contains(tint)));
/** The square above a product's name (photo or initial), inside its card. */
const box = (name: string) => screen.getByRole("button", { name }).firstElementChild as HTMLElement;
const at = (sectionId: string, ...more: JourneyAction[]) => journeyAt({ type: "pickSection", sectionId }, ...more);

describe("MenuScreen (v2)", () => {
  it("lists the top sections on the rail", () => {
    renderMenu();
    expect(within(rail()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Hambúrgueres", "Bebidas", "Combos"]);
  });

  it("opens the product from its card and adds it only from the +", () => {
    const on = renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Hambúrguer clássico" }));
    expect(on.onOpenProduct).toHaveBeenCalledTimes(1);
    expect(on.onAddProduct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Hambúrguer clássico" }));
    expect(on.onAddProduct).toHaveBeenCalledTimes(1);
    expect(on.onOpenProduct).toHaveBeenCalledTimes(1);
  });

  it("scrolls the rail and keeps the picked category in view", () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    renderMenu(at("200"));
    expect(rail().className).toContain("overflow-y-auto");
    expect(within(rail()).getAllByRole("button").every((b) => b.className.includes("shrink-0"))).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(within(rail()).getByRole("button", { name: "Bebidas" }));
  });

  it("shows the rail's scrollbar instead of hiding it (COM-202)", () => {
    renderMenu();
    expect(rail().className).not.toContain("scrollbar-width:none");
    expect(rail().className).not.toContain("::-webkit-scrollbar]:hidden");
    expect(rail().classList.contains("kiosk-rail")).toBe(true);
  });

  it("uses Go's displayPrice as 'A partir de'", () => {
    renderMenu(at("200"));
    expect(screen.getByText(/^A partir de R\$\s2,50$/)).toBeTruthy();
  });

  it("shows Go's total on the bar, greyed while the basket is re-priced", () => {
    const one = journeyAt({ type: "addLine", line: line("2010") }, { type: "crossSellDismissed" });
    const priced = journeyReducer(one, pricedAt(one, 5.2));
    const two = journeyReducer(priced, { type: "lineQuantity", guid: "line-2010", quantity: 2 });
    renderMenu(two);
    const total = screen.getByText(/^R\$\s5,20$/);
    expect(total.className).toContain("opacity-50");
    expect(screen.getByText("2 itens")).toBeTruthy();
  });
});

describe("MenuScreen: dots and photo-less products (COM-202)", () => {
  it("gives every category the same red dot, picked or not", () => {
    renderMenu(at("200"));
    const dots = within(rail())
      .getAllByRole("button")
      .map((b) => b.querySelector("span[aria-hidden]")!);
    expect(dots).toHaveLength(3);
    expect(dots.every((dot) => dot.classList.contains("bg-detail"))).toBe(true);
  });

  it("leaves no class of the old tint rotation on the rail or the grid", () => {
    for (const id of ["100", "200", "300"]) {
      renderMenu(at(id));
      expect(withTint(rail())).toEqual([]);
      expect(withTint(main())).toEqual([]);
      cleanup();
    }
  });

  it("puts a product without a photo on the neutral background, and a sold-out one on the ground", () => {
    const noPhotos = menuWithSection("200", (s) => ({
      ...s,
      products: s.products.map((p) => ({ ...p, picture: null, available: p.id !== "2010" })),
    }));
    renderMenu(journeyAt({ type: "relocalized", language: "pt-BR", menu: noPhotos, strings }, { type: "pickSection", sectionId: "200" }));
    expect(box("Refrigerante de cola").classList.contains("bg-image-bg")).toBe(true);
    const soldOut = screen.getAllByRole("button").find((b) => b.getAttribute("aria-label")?.endsWith(strings["menu.unavailable"]))!;
    expect((soldOut.firstElementChild as HTMLElement).classList.contains("bg-ground")).toBe(true);
  });
});

describe("MenuScreen: descriptions on the card (COM-202)", () => {
  it("shows one line of the description under the name, and nothing when there is none", () => {
    renderMenu(at("200"));
    const cola = screen.getByRole("button", { name: "Refrigerante de cola" });
    const description = within(cola).getByText("Cola bem gelada");
    expect(description.className).toContain("truncate");
    expect(description.className).toContain("text-[27px]");
    const pint = screen.getByRole("button", { name: menu.products["2010"].name });
    expect(pint.querySelector("p")).toBeNull();
  });
});

describe("MenuScreen: subcategories (COM-202)", () => {
  it("shows a category's own products, then one tile per subcategory, and none of the subcategory's products", () => {
    const on = renderMenu(at("100"));
    expect(screen.getByRole("heading", { level: 1, name: "Hambúrgueres" })).toBeTruthy();
    const product = screen.getByRole("button", { name: "Hambúrguer clássico" });
    const tile = screen.getByRole("button", { name: "Vegetarianos, 1 opção" });
    expect(product.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hambúrguer vegetariano" })).toBeNull();
    expect(screen.queryByRole("button", { name: strings["menu.back"] })).toBeNull();
    fireEvent.click(tile);
    expect(on.onOpenSubsection).toHaveBeenCalledWith("110");
  });

  it("a tile without a photo shows the name inside on the neutral background", () => {
    renderMenu(at("100"));
    const tile = screen.getByRole("button", { name: "Vegetarianos, 1 opção" });
    const square = tile.firstElementChild as HTMLElement;
    expect(square.classList.contains("bg-image-bg")).toBe(true);
    expect(within(square).getByText("Vegetarianos")).toBeTruthy();
    expect(tile.querySelector("img")).toBeNull();
    expect(within(tile).getByText("1 opção")).toBeTruthy();
  });

  it("a tile with a photo fills it with the thumbnail and puts the name under it", () => {
    const picture = menu.sections[0].picture ?? { url: "/media/veg.jpg", alt: null };
    const withPhoto = menuWithSection("110", (s) => ({ ...s, picture }));
    renderMenu(journeyAt({ type: "relocalized", language: "pt-BR", menu: withPhoto, strings }, { type: "pickSection", sectionId: "100" }));
    const tile = screen.getByRole("button", { name: "Vegetarianos, 1 opção" });
    const square = tile.firstElementChild as HTMLElement;
    expect(square.querySelector("img")?.getAttribute("width")).toBe("384");
    expect(within(square).queryByText("Vegetarianos")).toBeNull();
    expect(within(tile).getByText("Vegetarianos")).toBeTruthy();
  });

  it("inside a subcategory shows only its products, with 'Voltar', and the rail keeps the top category pressed", () => {
    const on = renderMenu(at("100", { type: "openSubsection", sectionId: "110" }));
    expect(screen.getByRole("heading", { level: 1, name: "Vegetarianos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hambúrguer vegetariano" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hambúrguer clássico" })).toBeNull();
    expect(within(rail()).getByRole("button", { name: "Hambúrgueres" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: strings["menu.back"] }));
    expect(on.onSectionBack).toHaveBeenCalledTimes(1);
  });

  it("a category with no subcategories renders as before: no tiles, no 'Voltar'", () => {
    renderMenu(at("200"));
    expect(screen.getByRole("heading", { level: 1, name: "Bebidas" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: strings["menu.back"] })).toBeNull();
    expect(screen.queryByRole("button", { name: /, \d+ opç/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Refrigerante de cola" })).toBeTruthy();
  });
});

describe("MenuScreen: the order-type pill (take-out, COM-204)", () => {
  it("shows 'Para comer aqui' as before, not tappable, when take-out is not served", () => {
    renderMenu();
    expect(screen.getByText(strings["menu.dineIn"])).toBeTruthy();
    expect(screen.queryByRole("button", { name: new RegExp(strings["menu.switchType"]) })).toBeNull();
  });

  it("switches with one tap when take-out is served", () => {
    const onSwitch = vi.fn();
    renderMenu(journeyAt(), onSwitch);
    const pill = screen.getByRole("button", { name: `${strings["menu.dineIn"]} ${strings["menu.switchType"]}` });
    fireEvent.click(pill);
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it("says 'Para levar' on a take-out order", () => {
    renderMenu({ ...journeyAt(), orderType: "TAKE_OUT" }, vi.fn());
    expect(screen.getByRole("button", { name: `${strings["menu.takeOut"]} ${strings["menu.switchType"]}` })).toBeTruthy();
    expect(screen.queryByText(strings["menu.dineIn"])).toBeNull();
  });
});
