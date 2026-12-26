import { describe, expect, it } from "vitest";

import {
  hasOptionKinds,
  kitchenLines,
  type KitchenOrder,
  lineSummary,
  orderLabel,
  readyAt,
  originLabel,
  takeOutLabel,
  updatedAt,
} from "./order";

type Line = NonNullable<KitchenOrder["orderItems"]>[number];

const line = (id: string, name: string, modifiers: Line[] = [], specialNotes: string | null = null): Line => ({
  id,
  name,
  quantity: 1,
  modifiers,
  specialNotes,
});
const mod = (id: string, name: string, quantity = 1, modifiers: Line[] = []): Line => ({
  id,
  name,
  quantity,
  modifiers,
});

const order = (orderItems: Line[], history: KitchenOrder["history"] = []): KitchenOrder =>
  ({
    number: "20261110-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN",
    status: "PAID",
    version: 1,
    placedAt: "2026-11-10T12:00:00Z",
    history,
    basketId: "B-1",
    subTotal: 0,
    tax: 0,
    total: 0,
    orderItems,
  }) as KitchenOrder;

describe("kitchenLines", () => {
  it("merges one line per unit into one line with the quantity", () => {
    const lines = kitchenLines(
      order([line("2001", "Cappuccino", [mod("2001-L", "Grande")]), line("2001", "Cappuccino", [mod("2001-L", "Grande")])]),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ id: "2001", name: "Cappuccino", quantity: 2, options: ["Grande"], note: null });
  });

  it("keeps different choices and different notes apart", () => {
    const lines = kitchenLines(
      order([
        line("2001", "Cappuccino", [mod("2001-L", "Grande")]),
        line("2001", "Cappuccino", [mod("2001-S", "Pequeno")]),
        line("2001", "Cappuccino", [mod("2001-L", "Grande")], "Bem quente"),
      ]),
    );
    expect(lines.map((l) => [l.quantity, l.options, l.note])).toEqual([
      [1, ["Grande"], null],
      [1, ["Pequeno"], null],
      [1, ["Grande"], "Bem quente"],
    ]);
  });

  it("lists nested options depth-first, with their quantity", () => {
    const [burger] = kitchenLines(
      order([
        line("1001", "Burger", [mod("X-CHEESE", "Queijo", 2), mod("X-SAUCE", "Molho", 1, [mod("S-BBQ", "Barbecue")])]),
      ]),
    );
    expect(burger.options).toEqual(["2× Queijo", "Molho", "Barbecue"]);
    expect(burger.choices).toEqual([
      { id: "X-CHEESE", name: "Queijo" },
      { id: "X-SAUCE", name: "Molho" },
      { id: "S-BBQ", name: "Barbecue" },
    ]);
  });

  it("names a line by its id when Go sent no name", () => {
    const [plain] = kitchenLines(order([{ id: "3001", quantity: 1 }]));
    expect(plain).toMatchObject({ name: "3001", options: [], choices: [] });
  });
});

describe("option kinds (contract 2.4.0)", () => {
  const kind = (m: Line, modifierType: Line["modifierType"]): Line => ({ ...m, modifierType });
  // Design 2026-12-10-com-sem-modifiers 5.4: the pizza with extras and two ingredients taken out.
  const pizza = (): Line => ({
    ...line("P", "Pizza (queijo, tomate e orégano)", [
      kind(mod("TRAD", "Tradicional (22x9cm)"), "SIZE"),
      kind(mod("TOM", "Tomate"), "INGR"),
      kind(mod("AZE", "Azeitona"), "INGM"),
      kind(mod("MIL", "Milho", 2), "INGM"),
    ]),
    removed: [
      { id: "MUS", name: "Mussarela" },
      { id: "ORE", name: "Orégano" },
    ],
  });

  it("splits choices, Com: and Sem:, and hides the ingredients kept", () => {
    const [l] = kitchenLines(order([pizza()]));
    expect(l.options).toEqual(["Tradicional (22x9cm)"]);
    expect(l.extras).toEqual(["Azeitona", "2× Milho"]);
    expect(l.removed).toEqual(["Mussarela", "Orégano"]);
    // "Acabou" still offers every option, the kept ingredient included.
    expect(l.choices.map((c) => c.id)).toEqual(["TRAD", "TOM", "AZE", "MIL"]);
    expect(lineSummary(l)).toBe("Tradicional (22x9cm) · Com: Azeitona, 2× Milho · Sem: Mussarela, Orégano");
  });

  it("puts nested extras under Com: and nested removals under the product's Sem:", () => {
    const meal = line("M", "Combo", [
      { ...kind(mod("B", "X-Salada", 1, [kind(mod("OVO", "Ovo"), "INGM")]), "MODI"), removed: [{ id: "ALF", name: "Alface" }] },
    ]);
    const [l] = kitchenLines(order([meal]));
    expect(l).toMatchObject({ options: ["X-Salada"], extras: ["Ovo"], removed: ["Alface"] });
  });

  it("reads a line whose options were all taken out by its removed alone", () => {
    const bare = { ...line("P", "Pizza"), removed: [{ id: "MUS", name: "Mussarela" }] };
    expect(hasOptionKinds(bare)).toBe(true);
    expect(kitchenLines(order([bare]))[0]).toMatchObject({ options: [], extras: [], removed: ["Mussarela"] });
  });

  it("shows an order priced before 2.4.0 as before: every option, and the note", () => {
    const old = line("P", "Pizza", [mod("TRAD", "Tradicional"), mod("TOM", "Tomate"), mod("AZE", "Azeitona")], "sem Mussarela");
    expect(hasOptionKinds(old)).toBe(false);
    const [l] = kitchenLines(order([old]));
    expect(l).toMatchObject({ options: ["Tradicional", "Tomate", "Azeitona"], extras: [], removed: [], note: "sem Mussarela" });
  });

  it("keeps a plain line and one with an ingredient taken out apart", () => {
    const plain = line("P", "Pizza", [kind(mod("MUS", "Mussarela"), "INGR"), kind(mod("TOM", "Tomate"), "INGR")]);
    const without = { ...line("P", "Pizza", [kind(mod("TOM", "Tomate"), "INGR")]), removed: [{ id: "MUS", name: "Mussarela" }] };
    const lines = kitchenLines(order([plain, without, plain]));
    expect(lines.map((l) => [l.quantity, l.removed])).toEqual([
      [2, []],
      [1, ["Mussarela"]],
    ]);
  });
});

describe("order times", () => {
  const history: KitchenOrder["history"] = [
    { status: "PAID", at: "2026-11-10T12:00:00Z", by: "KIOSK" },
    { status: "PREPARING", at: "2026-11-10T12:02:00Z", by: "KITCHEN" },
    { status: "READY", at: "2026-11-10T12:09:00Z", by: "KITCHEN" },
  ];

  it("updatedAt is the last change", () => {
    expect(updatedAt(order([], history))).toBe("2026-11-10T12:09:00Z");
    expect(updatedAt(order([], []))).toBe("2026-11-10T12:00:00Z");
  });

  it("readyAt is the last READY while the order is ready", () => {
    expect(readyAt({ ...order([], history), status: "READY" })).toBe("2026-11-10T12:09:00Z");
    expect(readyAt({ ...order([], history), status: "PREPARING" })).toBeNull();
  });
});

describe("origin labels", () => {
  // Placed by the cashier at the counter: paid, with no table and no basket.
  const counter = (): KitchenOrder => ({ ...order([]), basketId: undefined });

  it("names the table of a table order and the counter of a counter order", () => {
    expect(originLabel(order([]))).toBeNull();
    expect(originLabel({ ...order([]), tableNumber: "7", basketId: undefined })).toBe("Mesa 7");
    expect(originLabel(counter())).toBe("Balcão");
  });

  it("puts the origin before the order number", () => {
    expect(orderLabel(order([]))).toBe("Pedido 42");
    expect(orderLabel({ ...order([]), tableNumber: "7", customerCheckNumber: "43" })).toBe(
      "Mesa 7, pedido 43",
    );
    expect(orderLabel(counter())).toBe("Balcão, pedido 42");
  });
});

describe("take-out label (contract 2.3.0)", () => {
  it("says PARA LEVAR for a take-out order only", () => {
    expect(takeOutLabel({ ...order([]), orderType: "TAKE_OUT" })).toBe("PARA LEVAR");
    expect(takeOutLabel({ ...order([]), orderType: "DINEIN" })).toBeNull();
  });
});
