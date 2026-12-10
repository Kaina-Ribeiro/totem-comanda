import { describe, expect, it } from "vitest";

import { applyScenario, now } from "../../../mock/state";
import { guestMenu } from "../../../mock/v2/menu";
import { type BasketLine, toOrderItems } from "./basket";
import { canAdd, draftToLine, initialDraft } from "./builder";
import { fitBasket, fitLine, lineMissingChoice } from "./menu-change";
import { type KioskMenu, type MenuGroup, type MenuOption, type Product, readMenu } from "./menu-graph";

// The real cases of 10 Dec 2026 on itodev (design 2026-12-10-kiosk-menu-change-mid-order, 6),
// on hand-made products: only the ids, groups and prices that matter here.

const option = (id: string, extra: Partial<MenuOption> = {}): MenuOption => ({
  id,
  type: "ITEM",
  name: id,
  kitchenName: id,
  price: 0,
  available: true,
  defaultQuantity: 0,
  minChoices: 0,
  maxChoices: 1,
  groups: [],
  ...extra,
});

const ingredient = (id: string, name: string, extra: Partial<MenuOption> = {}) =>
  option(id, { name, kitchenName: name, defaultQuantity: 1, ...extra });

const group = (parent: string, id: string, options: MenuOption[], extra: Partial<MenuGroup> = {}): MenuGroup => ({
  key: `${parent}/${id}`,
  id,
  kind: "MODIFIERS",
  name: id,
  modifierType: "MODI",
  min: 0,
  max: 0,
  options,
  ...extra,
});

const product = (id: string, groups: MenuGroup[], extra: Partial<Product> = {}): Product => ({
  id,
  type: "ITEM",
  name: id,
  description: null,
  price: 10,
  displayPrice: null,
  available: true,
  picture: null,
  allergens: [],
  allergenTraces: [],
  allergensDeclared: false,
  calories: null,
  badges: [],
  crossSellIds: [],
  swapSell: null,
  groups,
  ...extra,
});

const menuOf = (...products: Product[]): KioskMenu => ({
  menuId: "m",
  validUntil: null,
  sections: [],
  products: Object.fromEntries(products.map((p) => [p.id, p])),
});

const picked = (line: BasketLine) => line.picks.map((p) => [p.optionId, p.quantity]);

const BAURU = "cp-lanches-bauru";
const bauru = (cheese: MenuOption) =>
  product(BAURU, [
    group(
      BAURU,
      "grp-ingredientes-bauru",
      [cheese, ingredient("ing-presunto", "Presunto"), ingredient("ing-tomate", "Tomate"), ingredient("ing-oregano", "Orégano")],
      { modifierType: "INGR", name: "Ingredientes" },
    ),
    group(BAURU, "grp-adicionais-bauru", [option("add-ovo", { name: "Ovo", price: 3 })], { modifierType: "INGM" }),
  ]);
const bauruBefore = bauru(ingredient("ing-queijo", "Queijo"));
const bauruAfter = bauru(ingredient("ing-mussarela", "Mussarela"));
// The guest's Bauru at 13:24: "Ovo", "Sem: Presunto".
const bauruLine: BasketLine = {
  guid: "bauru",
  productId: BAURU,
  quantity: 1,
  picks: [
    { groupKey: `${BAURU}/grp-ingredientes-bauru`, optionId: "ing-queijo", quantity: 1 },
    { groupKey: `${BAURU}/grp-ingredientes-bauru`, optionId: "ing-tomate", quantity: 1 },
    { groupKey: `${BAURU}/grp-ingredientes-bauru`, optionId: "ing-oregano", quantity: 1 },
    { groupKey: `${BAURU}/grp-adicionais-bauru`, optionId: "add-ovo", quantity: 1 },
  ],
};

describe("fitLine: the cases of 10 Dec 2026", () => {
  it("Bauru: Queijo became Mussarela, the Ovo and the Presunto taken out stay", () => {
    const { line, fit } = fitLine(bauruLine, bauruBefore, bauruAfter);
    expect(fit).toBe("changed");
    expect(picked(line)).toEqual([
      ["ing-mussarela", 1],
      ["ing-tomate", 1],
      ["ing-oregano", 1],
      ["add-ovo", 1],
    ]);
    const [item] = toOrderItems(menuOf(bauruAfter), [line], true);
    expect(item.specialNotes).toBe("sem Presunto");
  });

  it("Pão na chapa: the Ovo ×2 follows its move to another group; the Queijo default is gone", () => {
    const PAO = "cp-lanches-pao-na-chapa";
    const ovo = option("add-ovo", { name: "Ovo", price: 3, maxChoices: 2 });
    const ingredients = (...options: MenuOption[]) =>
      group(PAO, "grp-ingredientes-pao", options, { modifierType: "INGR" });
    const before = product(PAO, [
      ingredients(ingredient("ing-manteiga", "Manteiga"), ingredient("ing-queijo", "Queijo")),
      group(PAO, "grp-adicionais-ovo", [ovo], { modifierType: "INGM" }),
    ]);
    const after = product(PAO, [
      ingredients(ingredient("ing-manteiga", "Manteiga")),
      group(PAO, "grp-adicionais-pao-na-chapa", [option("add-bacon", { price: 4 }), ovo], { modifierType: "INGM" }),
    ]);
    const line: BasketLine = {
      guid: "pao",
      productId: PAO,
      quantity: 1,
      picks: [
        { groupKey: `${PAO}/grp-ingredientes-pao`, optionId: "ing-manteiga", quantity: 1 },
        { groupKey: `${PAO}/grp-ingredientes-pao`, optionId: "ing-queijo", quantity: 1 },
        { groupKey: `${PAO}/grp-adicionais-ovo`, optionId: "add-ovo", quantity: 2 },
      ],
    };
    const fitted = fitLine(line, before, after);
    expect(fitted.fit).toBe("changed");
    expect(fitted.line.picks).toEqual([
      { groupKey: `${PAO}/grp-ingredientes-pao`, optionId: "ing-manteiga", quantity: 1 },
      { groupKey: `${PAO}/grp-adicionais-pao-na-chapa`, optionId: "add-ovo", quantity: 2 },
    ]);
  });

  it("a pick that only moved to another group, same id and quantity, is not a change", () => {
    const P = "p";
    const before = product(P, [group(P, "grp-a", [option("add-ovo", { price: 3 })])]);
    const after = product(P, [group(P, "grp-b", [option("add-ovo", { price: 3 })])]);
    const line: BasketLine = { guid: "l", productId: P, quantity: 1, picks: [{ groupKey: "p/grp-a", optionId: "add-ovo", quantity: 1 }] };
    const fitted = fitLine(line, before, after);
    expect(fitted.fit).toBe("same");
    // The pick has its new group's key, or the order would leave it out.
    expect(fitted.line.picks).toEqual([{ groupKey: "p/grp-b", optionId: "add-ovo", quantity: 1 }]);
  });

  it("a pick is dropped when its id is in no group, or in more than one, of the new level", () => {
    const P = "p";
    const before = product(P, [group(P, "grp-a", [option("x")])]);
    const after = product(P, [group(P, "grp-b", [option("x")]), group(P, "grp-c", [option("x")])]);
    const line: BasketLine = { guid: "l", productId: P, quantity: 1, picks: [{ groupKey: "p/grp-a", optionId: "x", quantity: 1 }] };
    expect(fitLine(line, before, after)).toMatchObject({ fit: "changed", line: { picks: [] } });
  });

  it("Caldo de cana: a new required group with no default (Gelo) needs the guest's choice", () => {
    const CALDO = "cp-caldo-de-cana";
    const limao = group(CALDO, "grp-sabor", [option("opt-limao", { name: "Limão" })], { max: 1 });
    const gelo = group(CALDO, "grp-gelo", [option("opt-com-gelo"), option("opt-sem-gelo")], { name: "Gelo", min: 1, max: 1 });
    const before = product(CALDO, [limao]);
    const after = product(CALDO, [limao, gelo]);
    const line: BasketLine = {
      guid: "caldo",
      productId: CALDO,
      quantity: 1,
      picks: [{ groupKey: `${CALDO}/grp-sabor`, optionId: "opt-limao", quantity: 1 }],
    };
    const fitted = fitLine(line, before, after);
    expect(fitted.fit).toBe("needsChoice");
    expect(picked(fitted.line)).toEqual([["opt-limao", 1]]);
    expect(lineMissingChoice(menuOf(after), fitted.line)?.name).toBe("Gelo");
  });

  it("a new group gets its defaults, as a new line would", () => {
    const P = "p";
    const before = product(P, []);
    const after = product(P, [group(P, "grp-molho", [option("ketchup", { defaultQuantity: 1 }), option("mostarda")])]);
    const line: BasketLine = { guid: "l", productId: P, quantity: 1, picks: [] };
    expect(fitLine(line, before, after)).toMatchObject({ fit: "changed", line: { picks: [{ optionId: "ketchup" }] } });
  });

  it("the 300 ml caldo became a size of another product: the line is gone and stays as it was", () => {
    const before = product("cp-caldo-de-cana-300ml", []);
    const line: BasketLine = { guid: "l", productId: before.id, quantity: 1, picks: [] };
    expect(fitLine(line, before, undefined)).toEqual({ line, fit: "gone" });
  });
});

describe("fitLine: what is picked", () => {
  const P = "p";
  const extras = (...options: MenuOption[]) => group(P, "grp-extras", options, { modifierType: "INGM" });
  const pick = (optionId: string, quantity = 1, groupKey = "p/grp-extras") => ({ groupKey, optionId, quantity });
  const lineWith = (...picks: BasketLine["picks"]): BasketLine => ({ guid: "l", productId: P, quantity: 2, picks });

  it("a paid extra deleted from the menu is dropped", () => {
    const before = product(P, [extras(option("add-ovo", { price: 3 }), option("add-bacon", { price: 4 }))]);
    const after = product(P, [extras(option("add-bacon", { price: 4 }))]);
    const fitted = fitLine(lineWith(pick("add-ovo"), pick("add-bacon")), before, after);
    expect(fitted.fit).toBe("changed");
    expect(picked(fitted.line)).toEqual([["add-bacon", 1]]);
    expect(fitted.line.quantity).toBe(2);
  });

  it("a paid extra switched off (Acabou) is dropped", () => {
    const before = product(P, [extras(option("add-ovo", { price: 3 }))]);
    const after = product(P, [extras(option("add-ovo", { price: 3, available: false }))]);
    expect(fitLine(lineWith(pick("add-ovo")), before, after)).toMatchObject({ fit: "changed", line: { picks: [] } });
  });

  it("a default ingredient switched off is not picked", () => {
    const ingredients = (...options: MenuOption[]) => group(P, "grp-ing", options, { modifierType: "INGR" });
    const before = product(P, [ingredients(ingredient("ing-tomate", "Tomate"), ingredient("ing-alface", "Alface"))]);
    const after = product(P, [
      ingredients(ingredient("ing-tomate", "Tomate", { available: false }), ingredient("ing-alface", "Alface")),
    ]);
    const line = lineWith(pick("ing-tomate", 1, "p/grp-ing"), pick("ing-alface", 1, "p/grp-ing"));
    const fitted = fitLine(line, before, after);
    expect(fitted.fit).toBe("changed");
    expect(picked(fitted.line)).toEqual([["ing-alface", 1]]);
  });

  it("the product itself switched off is left untouched, for the Core to name it", () => {
    const before = product(P, [extras(option("add-ovo"))]);
    const after = product(P, [extras(option("add-bacon"))], { available: false });
    const line = lineWith(pick("add-ovo"));
    expect(fitLine(line, before, after)).toEqual({ line, fit: "same" });
  });

  it("the option's max lowered: the quantity is cut", () => {
    const before = product(P, [extras(option("add-ovo", { maxChoices: 3 }))]);
    const after = product(P, [extras(option("add-ovo", { maxChoices: 2 }))]);
    expect(picked(fitLine(lineWith(pick("add-ovo", 3)), before, after).line)).toEqual([["add-ovo", 2]]);
    expect(fitLine(lineWith(pick("add-ovo", 3)), before, after).fit).toBe("changed");
  });

  it("the group's max lowered: picks are cut in the line's order", () => {
    const options = [option("a"), option("b"), option("c")];
    const before = product(P, [group(P, "grp-extras", options, { max: 3 })]);
    const after = product(P, [group(P, "grp-extras", options, { max: 2 })]);
    const fitted = fitLine(lineWith(pick("c"), pick("a"), pick("b")), before, after);
    expect(fitted.fit).toBe("changed");
    expect(picked(fitted.line).map(([id]) => id).sort()).toEqual(["a", "c"]);
  });

  it("nested picks under a kept option are kept, and a nested group that is new gets its defaults", () => {
    const sauce = (...groups: MenuGroup[]) => option("x-sauce", { groups });
    const sauces = (parent: string) =>
      group(parent, "grp-sauce", [option("s-bbq"), option("s-mayo")], { min: 1, max: 1 });
    const size = (parent: string) => group(parent, "grp-size", [option("small", { defaultQuantity: 1 }), option("big")], { max: 1 });
    const before = product(P, [extras(sauce(sauces("p/grp-extras/x-sauce")))]);
    const after = product(P, [extras(sauce(sauces("p/grp-extras/x-sauce"), size("p/grp-extras/x-sauce")))]);
    const line = lineWith(pick("x-sauce"), pick("s-bbq", 1, "p/grp-extras/x-sauce/grp-sauce"));
    const fitted = fitLine(line, before, after);
    expect(fitted.fit).toBe("changed");
    expect(fitted.line.picks).toEqual([
      pick("x-sauce"),
      pick("s-bbq", 1, "p/grp-extras/x-sauce/grp-sauce"),
      pick("small", 1, "p/grp-extras/x-sauce/grp-size"),
    ]);
  });
});

describe("fitLine: what counts as a change", () => {
  const P = "p";
  const extras = (price: number) => group(P, "grp-extras", [option("add-ovo", { price })]);
  const line: BasketLine = { guid: "l", productId: P, quantity: 1, picks: [{ groupKey: "p/grp-extras", optionId: "add-ovo", quantity: 1 }] };

  it("the product's price changed: changed, picks untouched", () => {
    const fitted = fitLine(line, product(P, [extras(3)]), product(P, [extras(3)], { price: 12 }));
    expect(fitted).toEqual({ line, fit: "changed" });
  });

  it("a kept option's price changed: changed", () => {
    expect(fitLine(line, product(P, [extras(3)]), product(P, [extras(3.5)])).fit).toBe("changed");
  });

  it("prices are not compared on an order-type switch (each type has its own)", () => {
    expect(fitLine(line, product(P, [extras(3)]), product(P, [extras(3.5)], { price: 12 }), false).fit).toBe("same");
  });

  it("nothing changed but the description: same, the line as it was", () => {
    const fitted = fitLine(line, product(P, [extras(3)]), product(P, [extras(3)], { description: "Novo", name: "Outro" }));
    expect(fitted.fit).toBe("same");
    expect(fitted.line).toBe(line);
  });

  it("a line already short of a choice is not a menu change", () => {
    const required = group(P, "grp-size", [option("s"), option("m")], { min: 1, max: 1 });
    const empty: BasketLine = { guid: "l", productId: P, quantity: 1, picks: [] };
    expect(fitLine(empty, product(P, [required]), product(P, [required])).fit).toBe("same");
  });
});

describe("fitBasket", () => {
  it("a language change on an unchanged menu leaves every line the same", () => {
    applyScenario("afternoon");
    const pt = readMenu(guestMenu(now(), "pt-BR")!);
    const en = readMenu(guestMenu(now(), "en")!);
    // The contract's burger (extras, a nested sauce, ingredients) and every product that needs no choice.
    const burger: BasketLine = {
      guid: "burger",
      productId: "1001",
      quantity: 2,
      picks: [
        { groupKey: "1001/M-ING-1001", optionId: "I-LETTUCE", quantity: 1 },
        { groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 },
        { groupKey: "1001/M-EXTRAS", optionId: "X-SAUCE", quantity: 1 },
        { groupKey: "1001/M-EXTRAS/X-SAUCE/M-SAUCE", optionId: "S-BBQ", quantity: 1 },
      ],
    };
    const lines = Object.values(pt.products)
      .map((p) => ({ p, draft: initialDraft(p) }))
      .filter(({ p, draft }) => canAdd(p, draft))
      .map(({ p, draft }) => draftToLine(p, draft, `line-${p.id}`));
    lines.push(burger);
    expect(lines.length).toBeGreaterThan(3);
    const fitted = fitBasket(pt, en, lines);
    expect(fitted.altered).toEqual([]);
    expect(fitted.lines).toEqual(lines);
  });

  it("names the lines that changed or need a choice, not the gone or same ones", () => {
    const keep = product("keep", []);
    const before = menuOf(bauruBefore, keep, product("gone", []));
    const after = menuOf(bauruAfter, keep);
    const lines: BasketLine[] = [
      bauruLine,
      { guid: "keep", productId: "keep", quantity: 1, picks: [] },
      { guid: "gone", productId: "gone", quantity: 1, picks: [] },
    ];
    const fitted = fitBasket(before, after, lines);
    expect(fitted.altered).toEqual(["bauru"]);
    expect(fitted.lines[1]).toBe(lines[1]);
    expect(fitted.lines[2]).toBe(lines[2]);
  });
});
