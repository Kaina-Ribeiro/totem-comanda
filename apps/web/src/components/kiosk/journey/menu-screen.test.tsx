// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RefObject } from "react";
import { describe, expect, it, vi } from "vitest";

import { formatMoney } from "@/lib/format/money";

import { type JourneyAction, journeyReducer } from "./journey-state";
import { MenuScreen, type MenuScroll, productPrice } from "./menu-screen";
import { journeyAt, line, menu, menuWithSection, pricedAt, strings } from "./test-journey";

function renderMenu(journey = journeyAt(), onSwitchOrderType?: () => void, scrollRef?: RefObject<MenuScroll | null>) {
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
      scrollRef={scrollRef}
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
  it("gives every category a yellow dot, dark on the picked one (already yellow)", () => {
    renderMenu(at("200"));
    const buttons = within(rail()).getAllByRole("button");
    const dot = (b: HTMLElement) => b.querySelector("span[aria-hidden]")!;
    expect(buttons).toHaveLength(3);
    for (const b of buttons) {
      const picked = b.getAttribute("aria-pressed") === "true";
      expect(dot(b).classList.contains(picked ? "bg-on-accent" : "bg-accent")).toBe(true);
      expect(dot(b).classList.contains("bg-detail")).toBe(false);
    }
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
    renderMenu(journeyAt({ type: "relocalized", language: "pt-BR", menu: noPhotos, menuEtag: null, strings }, { type: "pickSection", sectionId: "200" }));
    expect(box("Refrigerante de cola").classList.contains("bg-image-bg")).toBe(true);
    const soldOut = screen.getAllByRole("button").find((b) => b.getAttribute("aria-label")?.endsWith(strings["menu.unavailable"]))!;
    expect((soldOut.firstElementChild as HTMLElement).classList.contains("bg-ground")).toBe(true);
  });
});

describe("MenuScreen: the card", () => {
  it("shows no description: it is on the item screen only", () => {
    renderMenu(at("200"));
    const cola = screen.getByRole("button", { name: "Refrigerante de cola" });
    expect(within(cola).queryByText("Cola bem gelada")).toBeNull();
    expect(cola.querySelector("p")).toBeNull();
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
    renderMenu(journeyAt({ type: "relocalized", language: "pt-BR", menu: withPhoto, menuEtag: null, strings }, { type: "pickSection", sectionId: "100" }));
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

describe("MenuScreen: 'A partir de' only when the price varies", () => {
  const can = {
    ...menu.products["2010"],
    displayPrice: 7,
    groups: [{ ...menu.products["2001"].groups[0], min: 1, max: 1, options: menu.products["2001"].groups[0].options.map((o) => ({ ...o, price: 0 })) }],
  };

  it("shows a plain price when every required choice costs the same", () => {
    expect(productPrice(can, strings)).toBe(formatMoney(7));
  });

  it("keeps 'A partir de' when sizes differ, and the own price without a display price", () => {
    expect(productPrice(menu.products["2001"], strings)).toBe(`A partir de ${formatMoney(2.5)}`);
    expect(productPrice(menu.products["2010"], strings)).toBe(formatMoney(menu.products["2010"].price));
  });
});

describe("MenuScreen: back to the menu lands where the guest was", () => {
  it("restores the content and rail scroll for the same section, and not for another", () => {
    const scrollRef: RefObject<MenuScroll | null> = { current: null };
    renderMenu(at("200"), undefined, scrollRef);
    main().scrollTop = 640;
    fireEvent.scroll(main());
    expect(scrollRef.current).toEqual({ path: "200", contentTop: 640, railTop: 0 });
    cleanup();

    renderMenu(at("200"), undefined, scrollRef);
    expect(main().scrollTop).toBe(640);
    cleanup();

    renderMenu(at("300"), undefined, scrollRef);
    expect(main().scrollTop).toBe(0);
  });

  it("goes to the top when the section changes while the menu is open, and on a new journey", () => {
    const scrollRef: RefObject<MenuScroll | null> = { current: { path: "200", contentTop: 640, railTop: 0 } };
    const menuAt = (sectionId: string) => (
      <MenuScreen
        brand="Padaria Teste"
        journey={at(sectionId)}
        strings={strings}
        onPickSection={vi.fn()}
        onOpenSubsection={vi.fn()}
        onSectionBack={vi.fn()}
        onOpenProduct={vi.fn()}
        onAddProduct={vi.fn()}
        onOpenBasket={vi.fn()}
        onCancel={vi.fn()}
        scrollRef={scrollRef}
      />
    );
    const { rerender } = render(menuAt("200"));
    expect(main().scrollTop).toBe(640);
    rerender(menuAt("300"));
    expect(main().scrollTop).toBe(0);
    cleanup();
    // A new journey (the journey clears the ref) opens at the top.
    renderMenu(at("200"), undefined, { current: null });
    expect(main().scrollTop).toBe(0);
  });
});

