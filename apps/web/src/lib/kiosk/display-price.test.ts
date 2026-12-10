import { beforeEach, describe, expect, it } from "vitest";

import { applyScenario, now } from "../../../mock/state";
import { guestMenu } from "../../../mock/v2/menu";
import { initialDraft, setOptionQuantity, setQuantity, toggleOption } from "./builder";
import { draftPrice, priceIsFixed } from "./display-price";
import { findProduct, type KioskMenu, type MenuGroup, type MenuOption, type Product, readMenu } from "./menu-graph";

let menu: KioskMenu;
beforeEach(() => {
  applyScenario("afternoon");
  menu = readMenu(guestMenu(now(), "pt-BR")!);
});

const product = (id: string) => findProduct(menu, id)!;
const group = (p: Product, id: string): MenuGroup => {
  const walk = (groups: MenuGroup[]): MenuGroup | undefined =>
    groups.find((g) => g.id === id) ?? walk(groups.flatMap((g) => g.options.flatMap((o) => o.groups)));
  return walk(p.groups)!;
};
const option = (g: MenuGroup, id: string) => g.options.find((o) => o.id === id)!;

const opt = (id: string, price: number, extra: Partial<MenuOption> = {}): MenuOption => ({
  id,
  type: "ITEM",
  name: id,
  kitchenName: id,
  price,
  available: true,
  defaultQuantity: 0,
  minChoices: 0,
  maxChoices: 1,
  groups: [],
  ...extra,
});
const grp = (id: string, min: number, max: number, options: MenuOption[]): MenuGroup => ({
  key: `P/${id}`,
  id,
  kind: "MODIFIERS",
  name: id,
  modifierType: "MODI",
  min,
  max,
  options,
});
const made = (price: number, groups: MenuGroup[], extra: Partial<Product> = {}): Product => ({
  ...product("1001"),
  type: "ITEM",
  price,
  displayPrice: null,
  groups,
  ...extra,
});

describe("draftPrice", () => {
  it("a plain item costs its price", () => {
    const croquette = made(7, []);
    expect(draftPrice(croquette, initialDraft(croquette))).toEqual({
      amount: 7,
      from: false,
    });
  });

  it("a sized item starts at its cheapest size, then costs the size picked", () => {
    const cola = product("2001");
    const [size] = cola.groups;
    expect(draftPrice(cola, initialDraft(cola))).toEqual({
      amount: 2.5,
      from: true,
    });
    const large = toggleOption(initialDraft(cola), size, option(size, "2001-L"));
    expect(draftPrice(cola, large)).toEqual({ amount: 3.2, from: false });
  });

  it("ignores a sized item's own price, as the Core does", () => {
    const sized = made(99, [{ ...grp("S", 1, 1, [opt("M", 13), opt("G", 26)]), kind: "SIZE" }], { type: "SIZED_ITEM" });
    expect(draftPrice(sized, initialDraft(sized)).amount).toBe(13);
  });

  it("adds extras times their quantity, and the item quantity multiplies it all", () => {
    const burger = product("1001");
    const extras = group(burger, "M-EXTRAS");
    let draft = setOptionQuantity(initialDraft(burger), extras, option(extras, "X-CHEESE"), 2);
    expect(draftPrice(burger, draft)).toEqual({ amount: 11.5, from: false });
    draft = setQuantity(draft, 2);
    expect(draftPrice(burger, draft).amount).toBe(23);
  });

  it("prices nested picks under their option, times the option's quantity", () => {
    const nested = grp("N", 0, 1, [opt("N1", 1.5)]);
    const outer = grp("O", 0, 0, [opt("O1", 2, { maxChoices: 3, groups: [nested] })]);
    const p = made(10, [outer]);
    let draft = setOptionQuantity(initialDraft(p), outer, outer.options[0], 2);
    draft = toggleOption(draft, nested, nested.options[0]);
    expect(draftPrice(p, draft).amount).toBe(17);
  });

  it("a required group not chosen yet counts its cheapest available option, then the pick", () => {
    const side = grp("SIDE", 1, 1, [opt("SALAD", 0.5), opt("FRIES", 1), opt("GONE", 0, { available: false })]);
    const combo = made(12, [side]);
    expect(draftPrice(combo, initialDraft(combo))).toEqual({
      amount: 12.5,
      from: true,
    });
    const fries = toggleOption(initialDraft(combo), side, side.options[1]);
    expect(draftPrice(combo, fries)).toEqual({ amount: 13, from: false });
  });

  it("charges default picks like any pick", () => {
    const p = made(5, [grp("D", 0, 1, [opt("D1", 1, { defaultQuantity: 1 })])]);
    expect(draftPrice(p, initialDraft(p)).amount).toBe(6);
  });

  it("sums in cents, so 0.1 + 0.2 is exactly 0.3", () => {
    const p = made(0.1, [grp("X", 0, 0, [opt("X1", 0.2, { defaultQuantity: 1 })])]);
    expect(draftPrice(p, initialDraft(p)).amount).toBe(0.3);
  });

  it("is not 'from' when every required choice costs the same", () => {
    const flavour = grp("F", 1, 1, [opt("COLA", 0), opt("GUARANA", 0)]);
    const can = made(7, [flavour]);
    expect(draftPrice(can, initialDraft(can))).toEqual({
      amount: 7,
      from: false,
    });
  });
});

describe("priceIsFixed", () => {
  it("is true when every required choice costs the same, unavailable ones included", () => {
    const flavour = grp("F", 1, 1, [opt("COLA", 0), opt("GUARANA", 0, { available: false })]);
    expect(priceIsFixed(made(7, [flavour, grp("EXTRA", 0, 2, [opt("E", 3)])]))).toBe(true);
  });

  it("is false when sizes or a required choice differ in price", () => {
    expect(priceIsFixed(product("2001"))).toBe(false);
    expect(priceIsFixed(product("3001"))).toBe(false);
  });

  it("is true with no required choice", () => {
    expect(priceIsFixed(product("1001"))).toBe(true);
  });
});
