import { beforeEach, describe, expect, it } from "vitest";

import { applyScenario, now } from "../../../mock/state";
import { guestMenu } from "../../../mock/v2/menu";
import { type BasketLine, type CheckItem, lineSummary, lineUnits, toOrderItems, type TotalsResponse } from "./basket";
import { kitchenNames, type KioskMenu, readMenu } from "./menu-graph";

let menu: KioskMenu;
beforeEach(() => {
  applyScenario("afternoon");
  menu = readMenu(guestMenu(now(), "pt-BR")!);
});

/** The contract's createTotals example: burger with 2 × cheese and a sauce with BBQ. */
const burger: BasketLine = {
  guid: "a",
  productId: "1001",
  quantity: 1,
  picks: [
    { groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 },
    { groupKey: "1001/M-EXTRAS", optionId: "X-SAUCE", quantity: 1 },
    { groupKey: "1001/M-EXTRAS/X-SAUCE/M-SAUCE", optionId: "S-BBQ", quantity: 1 },
  ],
};

describe("toOrderItems", () => {
  it("builds the contract's example tree, one product line per unit", () => {
    const items = toOrderItems(menu, [{ ...burger, quantity: 2 }], true);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      id: "1001",
      quantity: 1,
      uniqueId: 1,
      specialNotes: "sem Alface, sem Tomate",
      modifiers: [
        { id: "X-CHEESE", quantity: 2, uniqueId: 2, parentId: 1, position: 1, modifierType: "MODI" },
        { id: "X-SAUCE", quantity: 1, uniqueId: 3, parentId: 1, position: 3, modifierType: "MODI" },
        { id: "S-BBQ", quantity: 1, uniqueId: 4, parentId: 3, position: 1, modifierType: "MODI" },
      ],
    });
    expect(items[1].uniqueId).toBe(5);
    expect(items[1].modifiers?.map((m) => [m.uniqueId, m.parentId])).toEqual([
      [6, 5],
      [7, 5],
      [8, 7],
    ]);
  });

  it("sends a size as a SIZE modifier at its position", () => {
    const cola: BasketLine = {
      guid: "c",
      productId: "2001",
      quantity: 1,
      picks: [{ groupKey: "2001/2001-SIZE", optionId: "2001-L", quantity: 1 }],
    };
    expect(toOrderItems(menu, [cola], true)[0].modifiers).toEqual([
      { id: "2001-L", quantity: 1, uniqueId: 2, parentId: 1, position: 2, modifierType: "SIZE" },
    ]);
  });
});

describe("the kitchen note for ingredients taken out", () => {
  const keeping = (...optionIds: string[]): BasketLine => ({
    guid: "i",
    productId: "1001",
    quantity: 1,
    picks: optionIds.map((optionId) => ({ groupKey: "1001/M-ING-1001", optionId, quantity: 1 })),
  });

  it("names the ingredient taken out", () => {
    expect(toOrderItems(menu, [keeping("I-LETTUCE")], true)[0].specialNotes).toBe("sem Tomate");
  });

  it("writes no note once the Core API sends the removals (option-kinds served)", () => {
    expect(toOrderItems(menu, [keeping("I-LETTUCE")], false)[0]).not.toHaveProperty("specialNotes");
  });

  it("sends no note when every ingredient stays", () => {
    expect(toOrderItems(menu, [keeping("I-LETTUCE", "I-TOMATO")], true)[0]).not.toHaveProperty("specialNotes");
  });

  it("goes on every unit of the line", () => {
    const items = toOrderItems(menu, [{ ...keeping("I-LETTUCE"), quantity: 2 }], true);
    expect(items.map((item) => item.specialNotes)).toEqual(["sem Tomate", "sem Tomate"]);
  });

  it("stays in the kitchen's language for a guest in English", () => {
    const english = readMenu(guestMenu(now(), "en")!, kitchenNames(guestMenu(now(), "pt-BR")!));
    expect(toOrderItems(english, [keeping("I-LETTUCE")], true)[0].specialNotes).toBe("sem Tomate");
  });

  it("fits the contract's limit, cutting between whole names", () => {
    const options = Array.from({ length: 20 }, (_, i) => ({
      id: `I-${i}`,
      name: `Ingrediente ${i}`,
      kitchenName: `Ingrediente ${i}`,
      defaultQuantity: 1,
      groups: [],
    }));
    const long = {
      products: { P: { groups: [{ key: "P/G", modifierType: "INGR", options }] } },
    } as unknown as KioskMenu;
    const note = toOrderItems(long, [{ guid: "l", productId: "P", quantity: 1, picks: [] }], true)[0].specialNotes!;
    expect(note.length).toBeLessThanOrEqual(140);
    expect(note).toMatch(/^sem Ingrediente 0, .*sem Ingrediente \d+, …$/);
  });
});

describe("lineUnits", () => {
  it("maps Core's per-unit lines back to basket lines, in order", () => {
    const lines = [
      { ...burger, quantity: 2 },
      { guid: "w", productId: "2010", quantity: 1, picks: [] },
    ];
    const unit = (id: string, total: number) => ({ id, quantity: 1, total });
    const totals: TotalsResponse = {
      basketId: "B-1",
      subTotal: 0,
      tax: 0,
      total: 0,
      orderItems: [unit("1001", 11.5), unit("1001", 11.5), unit("2010", 5.2)],
    };
    const units = lineUnits(lines, totals);
    expect(units.get("a")?.total).toBe(11.5);
    expect(units.get("w")?.total).toBe(5.2);
    expect(lineUnits([{ ...burger, guid: "x" }], { ...totals, orderItems: [] }).get("x")).toBeNull();
  });
});

// Design 2026-12-11-kiosk-adjustments 5.4: what "Seu pedido" writes under a line.
describe("lineSummary", () => {
  type Product = Parameters<typeof lineSummary>[0];
  const option = (id: string, name: string, groups: unknown[] = [], defaultQuantity = 0) => ({ id, name, defaultQuantity, groups });
  const group = (key: string, modifierType: string, options: unknown[]) => ({ key, modifierType, options });
  const dish = (type: "ITEM" | "SIZED_ITEM", ...groups: unknown[]) =>
    ({ id: "D", type, name: "Parmegiana de carne", groups }) as unknown as Product;
  const extras = group("D/ADD", "INGM", [
    option("FEIJAO", "Feijão (cortesia)"),
    option("OVO", "Ovo", [group("D/ADD/OVO/M", "MODI", [option("MOLE", "Gema mole")])]),
    option("CEBOLA", "Cebola"),
  ]);
  const ingredients = group("D/ING", "INGR", [option("MOLHO", "Molho", [], 1), option("BACON", "Bacon")]);
  const line = (...picks: [string, string, number?][]): BasketLine => ({
    guid: "d",
    productId: "D",
    quantity: 1,
    picks: picks.map(([groupKey, optionId, quantity = 1]) => ({ groupKey, optionId, quantity })),
  });
  const priced = (price: number, total: number, ...modifiers: [string, number][]): CheckItem => ({
    id: "D",
    quantity: 1,
    price,
    total,
    modifiers: modifiers.map(([id, amount]) => ({ id, quantity: 1, total: amount })),
  });

  it("bills the dish's own price, each extra and the total, all as the Core priced them", () => {
    const summary = lineSummary(
      dish("ITEM", extras, ingredients),
      line(["D/ADD", "FEIJAO"], ["D/ADD", "OVO", 2], ["D/ADD/OVO/M", "MOLE"]),
      priced(36.9, 41.9, ["FEIJAO", 0], ["OVO", 5]),
      true,
    );
    expect(summary).toEqual({
      choices: [],
      removed: ["Molho"],
      extras: [
        { key: "D/ADD/FEIJAO", label: "Feijão (cortesia)", amount: 0 },
        // Its nested pick is named inside its row, with no amount of its own.
        { key: "D/ADD/OVO", label: "2× Ovo (Gema mole)", amount: 5 },
      ],
      bill: { base: { key: "D", label: "Parmegiana de carne", amount: 36.9 }, charged: [], total: 41.9 },
    });
  });

  it("a sized item's base row is its size", () => {
    const pastel = dish("SIZED_ITEM", group("D/SIZE", "SIZE", [option("TRAD", "Tradicional (22x9cm)")]), extras);
    const summary = lineSummary(
      pastel,
      line(["D/SIZE", "TRAD"], ["D/ADD", "CEBOLA"]),
      { ...priced(0, 13, ["TRAD", 10], ["CEBOLA", 3]), modifiers: [{ id: "TRAD", quantity: 1, price: 10, total: 10 }, { id: "CEBOLA", quantity: 1, total: 3 }] },
      true,
    );
    expect(summary.bill).toEqual({ base: { key: "D/SIZE/TRAD", label: "Tradicional (22x9cm)", amount: 10 }, charged: [], total: 13 });
    expect(summary.choices).toEqual([]);
  });

  it("bills a choice that costs extra and a priced ingredient; a free choice stays on the choices line", () => {
    const sides = group("D/SIDE", "MODI", [option("ARROZ", "Arroz"), option("FRITAS", "Fritas")]);
    const summary = lineSummary(
      dish("ITEM", sides, ingredients),
      line(["D/SIDE", "ARROZ"], ["D/SIDE", "FRITAS"], ["D/ING", "MOLHO"], ["D/ING", "BACON"]),
      priced(30, 37, ["ARROZ", 0], ["FRITAS", 4], ["MOLHO", 0], ["BACON", 3]),
      true,
    );
    expect(summary.bill?.charged).toEqual([
      { key: "D/SIDE/FRITAS", label: "Fritas", amount: 4 },
      { key: "D/ING/BACON", label: "Bacon", amount: 3 },
    ]);
    expect(summary.choices).toEqual(["Arroz"]);
  });

  it("has no bill with nothing to add up: the size and choices stay on the choices line", () => {
    const pastel = dish("SIZED_ITEM", group("D/SIZE", "SIZE", [option("TRAD", "Tradicional (22x9cm)")]), ingredients);
    const summary = lineSummary(pastel, line(["D/SIZE", "TRAD"], ["D/ING", "MOLHO"]), priced(0, 10, ["TRAD", 10], ["MOLHO", 0]), true);
    expect(summary).toEqual({ choices: ["Tradicional (22x9cm)"], removed: [], extras: [], bill: null });
  });

  it("has no bill when the line cannot be billed, and still lists its extras", () => {
    const summary = lineSummary(dish("ITEM", extras), line(["D/ADD", "CEBOLA"]), null, false);
    expect(summary.bill).toBeNull();
    expect(summary.extras).toEqual([{ key: "D/ADD/CEBOLA", label: "Cebola", amount: null }]);
  });

  it("keeps the bill's rows with no amounts while the line was never priced", () => {
    const summary = lineSummary(dish("ITEM", extras), line(["D/ADD", "CEBOLA"]), null, true);
    expect(summary.bill).toEqual({ base: { key: "D", label: "Parmegiana de carne", amount: null }, charged: [], total: null });
  });

  // itodev since 11 Dec 2026: the extras of a pastel and of the caldo hang from each size.
  const under = (size: string, ...groups: unknown[]) => option(size, size, groups);
  const atSize = group("D/SIZE/GRANDE/ADD", "INGM", [option("QUEIJO", "Mussarela"), option("BACON", "Bacon")]);
  const sized = (...groups: unknown[]) =>
    dish("SIZED_ITEM", group("D/SIZE", "SIZE", [under("GRANDE", atSize)]), ...groups);
  const grande = (total: number, sizeTotal: number, rows: [string, number][], ...others: CheckItem[]): CheckItem => ({
    id: "D",
    quantity: 1,
    price: 0,
    total,
    modifiers: [
      { id: "GRANDE", quantity: 1, price: 22, total: sizeTotal, modifiers: rows.map(([id, amount]) => ({ id, quantity: 1, total: amount })) },
      ...others,
    ],
  });
  const onGrande = line(["D/SIZE", "GRANDE"], ["D/SIZE/GRANDE/ADD", "QUEIJO"]);

  it("bills the extras under a size as the product's, from the size's own price", () => {
    const summary = lineSummary(sized(), onGrande, grande(30, 30, [["QUEIJO", 8]]), true);
    expect(summary).toEqual({
      choices: [],
      removed: [],
      extras: [{ key: "D/SIZE/GRANDE/ADD/QUEIJO", label: "Mussarela", amount: 8 }],
      bill: { base: { key: "D/SIZE/GRANDE", label: "GRANDE", amount: 22 }, charged: [], total: 30 },
    });
  });

  it("keeps a free choice of the product beside the extras under the size", () => {
    const ice = group("D/GELO", "MODI", [option("COM", "Com gelo")]);
    const summary = lineSummary(
      sized(ice),
      line(["D/SIZE", "GRANDE"], ["D/SIZE/GRANDE/ADD", "QUEIJO"], ["D/GELO", "COM"]),
      grande(30, 30, [["QUEIJO", 8]], { id: "COM", quantity: 1, total: 0 }),
      true,
    );
    expect([summary.choices, summary.extras.map((e) => e.amount), summary.bill?.charged]).toEqual([["Com gelo"], [8], []]);
  });

  it("names a sized line that cannot be billed by its size, with the extras under it", () => {
    const summary = lineSummary(sized(), onGrande, null, false);
    expect([summary.choices, summary.extras.map((e) => e.label)]).toEqual([["GRANDE"], ["Mussarela"]]);
  });

  it("gives an option picked in two groups a row each, with its own amount", () => {
    const drinks = [1, 2].map((n) => group(`D/DRINK-${n}`, "MODI", [option("COCA", "Coca")]));
    const summary = lineSummary(
      dish("ITEM", ...drinks),
      line(["D/DRINK-1", "COCA"], ["D/DRINK-2", "COCA", 2]),
      priced(20, 29, ["COCA", 3], ["COCA", 6]),
      true,
    );
    expect(summary.bill?.charged).toEqual([
      { key: "D/DRINK-1/COCA", label: "Coca", amount: 3 },
      { key: "D/DRINK-2/COCA", label: "2× Coca", amount: 6 },
    ]);
  });
});
