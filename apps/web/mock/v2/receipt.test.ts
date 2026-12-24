import { describe, expect, it } from "vitest";

import type { S } from "./http";
import { buildReceiptPaper } from "./receipt";

// The layout of the guest paper (Core API design 2026-12-24, section 6.3): the samples below are
// the design's, row by row, at 32 columns.

type Line = S["CheckItem"];
type Order = Parameters<typeof buildReceiptPaper>[0];

const RULE = "-".repeat(32);
/** `left` and `amount` on one 32-column row. */
const row = (left: string, amount: string) => left + " ".repeat(32 - left.length - amount.length) + amount;

const line = (name: string, price: number, total: number, extra: Partial<Line> = {}): Line => ({
  id: name,
  name,
  quantity: 1,
  price,
  total,
  ...extra,
});
const option = (name: string, modifierType: Line["modifierType"], price: number, total: number, extra: Partial<Line> = {}): Line => ({
  id: name,
  name,
  quantity: 1,
  price,
  total,
  ...(modifierType ? { modifierType } : {}),
  ...extra,
});
const without = (...names: string[]) => names.map((name) => ({ id: name, name }));

function order(items: Line[], total: number, extra: Partial<Order> = {}): Order {
  return {
    number: "20261224-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN",
    placedAt: "2026-12-24T17:32:00Z",
    orderItems: items,
    discounts: [],
    total,
    ...extra,
  };
}

const paper = (o: Order, method: "CARD" | "PIX" = "CARD", store = "Padaria Exemplo") =>
  buildReceiptPaper(o, method, store, "America/Sao_Paulo");
const text = (p: S["ReceiptPaper"]) => p.rows.map((r) => r.spans.map((s) => s.text).join(""));
/** The first row that reads `t`. */
const rowOf = (p: S["ReceiptPaper"], t: string) => p.rows[text(p).indexOf(t)];
/** The rows between the two rules around the items. */
const items = (p: S["ReceiptPaper"]) => text(p).slice(text(p).indexOf(RULE) + 1, text(p).indexOf(RULE, text(p).indexOf(RULE) + 1));

const burger = () =>
  line("Hambúrguer clássico", 8.5, 11.5, {
    removed: without("Alface", "Tomate"),
    modifiers: [option("Queijo extra", "INGM", 1.5, 3, { quantity: 2 }), option("Molho barbecue", "INGM", 0, 0)],
  });
const cola = () =>
  line("Refrigerante de cola", 0, 30, {
    modifiers: [option("Grande", "SIZE", 22, 30, { modifiers: [option("Limão", "INGM", 8, 8)] })],
  });

describe("the guest paper: the design's sample", () => {
  const sample = paper(
    order([burger(), cola()], 38.5, { discounts: [{ id: "BEMVINDO", value: 3 }] }),
  );

  it("is the 6.3 sample, row by row", () => {
    expect(text(sample)).toEqual([
      "Padaria Exemplo",
      "24/12/2026 14:32",
      "",
      "PEDIDO",
      "42",
      RULE,
      "1x Hambúrguer clássico   R$ 8,50",
      "   Sem: Alface, Tomate",
      "   Com:",
      "   + 2x Queijo extra     R$ 3,00",
      "   + Molho barbecue      R$ 0,00",
      "   Total do item        R$ 11,50",
      "",
      "1x Refrigerante de cola",
      "   Grande               R$ 22,00",
      "   Com:",
      "   + Limão               R$ 8,00",
      "   Total do item        R$ 30,00",
      RULE,
      "Desconto (BEMVINDO)     -R$ 3,00",
      "TOTAL                   R$ 38,50",
      "Pago com cartão",
      RULE,
      "Não é documento fiscal",
    ]);
  });

  it("keeps every LEFT row within 32 columns and has no control codes", () => {
    for (const r of sample.rows) {
      const length = r.spans.map((s) => s.text).join("").length;
      if (r.align === "LEFT") expect(length).toBeLessThanOrEqual(32);
      if (r.large) expect(length).toBeLessThanOrEqual(16);
    }
    expect(JSON.stringify(sample)).not.toMatch(/[\u0000-\u001f]|\{br\}|\{b\}/);
  });

  it("aligns, enlarges and bolds the right rows", () => {
    const at = (t: string) => rowOf(sample, t);
    expect(sample.orderNumber).toBe("20261224-0042");
    expect(at("Padaria Exemplo")).toEqual({ align: "CENTER", large: false, spans: [{ text: "Padaria Exemplo", bold: true }] });
    expect(at("24/12/2026 14:32")).toMatchObject({ align: "CENTER", large: false });
    expect(at("")).toEqual({ align: "CENTER", large: false, spans: [] });
    expect(at("PEDIDO")).toMatchObject({ align: "CENTER", large: true });
    expect(at("42")).toMatchObject({ align: "CENTER", large: true });
    expect(at(RULE)).toMatchObject({ align: "LEFT", large: false });
    expect(at("Não é documento fiscal")).toMatchObject({ align: "CENTER" });
    // "Sem:" and "Com:" are bold, and only those words.
    expect(at("   Sem: Alface, Tomate").spans).toEqual([
      { text: "   ", bold: false },
      { text: "Sem:", bold: true },
      { text: " Alface, Tomate", bold: false },
    ]);
    expect(at("   Com:").spans).toEqual([
      { text: "   ", bold: false },
      { text: "Com:", bold: true },
    ]);
    // "Total do item" and TOTAL are bold rows.
    expect(at("   Total do item        R$ 11,50").spans).toEqual([{ text: "   Total do item        R$ 11,50", bold: true }]);
    expect(at("TOTAL                   R$ 38,50").spans[0].bold).toBe(true);
    expect(at("1x Hambúrguer clássico   R$ 8,50").spans.every((s) => !s.bold)).toBe(true);
  });
});

describe("header, discounts and payment line", () => {
  it("shows PARA LEVAR, large and bold, under the number of a take-out order", () => {
    const p = paper(order([line("Pão", 5, 5, { removed: without("Manteiga") })], 5, { orderType: "TAKE_OUT" }));
    expect(text(p).slice(3, 6)).toEqual(["PEDIDO", "42", "PARA LEVAR"]);
    expect(p.rows[5]).toEqual({ align: "CENTER", large: true, spans: [{ text: "PARA LEVAR", bold: true }] });
  });

  it("wraps a long store name into bold rows and says how it was paid", () => {
    const p = paper(order([line("Pão", 5, 5)], 5), "PIX", "A Casa do Pastel do Mercado Municipal de Campos");
    expect(text(p).slice(0, 2)).toEqual(["A Casa do Pastel do Mercado", "Municipal de Campos"]);
    expect(p.rows[0].spans[0].bold).toBe(true);
    expect(text(p)).toContain("Pago com Pix");
  });

  it("writes thousands with a dot and puts an amount that does not fit on its own row", () => {
    const long = "x".repeat(27);
    const p = paper(order([line(long, 22, 1234.5)], 1234.5));
    expect(items(p)).toEqual([`1x ${long}`, row("", "R$ 1.234,50")]);
    expect(text(p)).toContain(row("TOTAL", "R$ 1.234,50"));
  });
});

describe("one product line (rules 1 to 8)", () => {
  it("lists a free choice before 'Sem:' and bills a charged option with its nested names", () => {
    const pizza = line("Pizza de calabresa", 38, 44, {
      modifiers: [option("Massa fina", "MODI", 0, 0), option("Borda de catupiry", "MODI", 6, 6)],
    });
    expect(items(paper(order([pizza], 44)))).toEqual([
      "1x Pizza de calabresa   R$ 38,00",
      "   Massa fina",
      "   + Borda de catupiry   R$ 6,00",
      "   Total do item        R$ 44,00",
    ]);
    const nested = line("Pizza", 38, 40, {
      modifiers: [option("Borda", "MODI", 1, 2, { modifiers: [option("Cheddar", "MODI", 0, 1), option("Bacon", "INGM", 1, 1)] })],
    });
    expect(items(paper(order([nested], 40)))).toContain(row("   + Borda (Cheddar)", "R$ 2,00"));
  });

  it("has no bill for a sized line with nothing to add: the size leads the choices", () => {
    const refri = line("Refrigerante de cola", 0, 22, {
      modifiers: [option("Grande", "SIZE", 22, 22), option("Com gelo", "MODI", 0, 0)],
    });
    expect(items(paper(order([refri], 22)))).toEqual(["1x Refrigerante de cola R$ 22,00", "   Grande, Com gelo"]);
  });

  it("names a counted choice and the counted choice nested under it, with and without a bill", () => {
    const free = line("Hambúrguer", 9, 9, {
      modifiers: [option("Molho", "MODI", 0, 0, { quantity: 2, modifiers: [option("Pimenta", "MODI", 0, 0, { quantity: 2 })] })],
    });
    expect(items(paper(order([free], 9)))).toEqual([row("1x Hambúrguer", "R$ 9,00"), "   2x Molho, 2x Pimenta"]);
    const charged = line("Hambúrguer", 9, 12, {
      modifiers: [option("Borda", "MODI", 1, 3, { quantity: 2, modifiers: [option("Mel", "MODI", 0, 1, { quantity: 2 })] })],
    });
    expect(items(paper(order([charged], 12)))).toEqual([
      row("1x Hambúrguer", "R$ 9,00"),
      row("   + 2x Borda (2x Mel)", "R$ 3,00"),
      row("   Total do item", "R$ 12,00"),
    ]);
  });

  it("bills a charged option under the size after the size row", () => {
    const pizza = line("Pizza", 0, 46, {
      modifiers: [option("Grande", "SIZE", 40, 46, { modifiers: [option("Borda de catupiry", "MODI", 6, 6)] })],
    });
    expect(items(paper(order([pizza], 46)))).toEqual([
      "1x Pizza",
      row("   Grande", "R$ 40,00"),
      row("   + Borda de catupiry", "R$ 6,00"),
      row("   Total do item", "R$ 46,00"),
    ]);
  });

  it("lists an extra nested in a choice under 'Com:' with no amount, after the extras that have one", () => {
    const combo = line("Combo X-Burger", 15, 17.5, {
      removed: without("Picles"),
      modifiers: [option("X-Burger", "MODI", 1.5, 2.5, { modifiers: [option("Cheddar", "INGM", 1, 1)] })],
    });
    expect(items(paper(order([combo], 17.5)))).toEqual([
      "1x Combo X-Burger       R$ 15,00",
      "   Sem: Picles",
      "   + X-Burger            R$ 2,50",
      "   Com:",
      "   + Cheddar",
      "   Total do item        R$ 17,50",
    ]);
  });

  it("has no bill when the only extras are nested ones, but 'Com:' still lists them", () => {
    const refri = line("Suco", 7, 7, {
      modifiers: [option("Copo", "MODI", 0, 0, { modifiers: [option("Gelo", "INGM", 0, 0)] })],
    });
    expect(items(paper(order([refri], 7)))).toEqual([row("1x Suco", "R$ 7,00"), "   Copo", "   Com:", "   + Gelo"]);
  });

  it("wraps 'Sem:' with the same indent and never shows a kept ingredient", () => {
    const x = line("X-Salada", 18, 18, {
      removed: without("Alface", "Tomate", "Cebola", "Picles", "Maionese", "Mostarda"),
      modifiers: [option("Queijo", "INGR", 0, 0)],
    });
    expect(items(paper(order([x], 18)))).toEqual([
      row("1x X-Salada", "R$ 18,00"),
      "   Sem: Alface, Tomate, Cebola,",
      "   Picles, Maionese, Mostarda",
    ]);
  });

  it("prints a line priced before option kinds as it was, with its notes", () => {
    const old = line("Hambúrguer", 9, 11, {
      specialNotes: "sem cebola",
      modifiers: [option("Queijo extra", undefined, 2, 2), option("Sem glúten", undefined, 0, 0, { modifiers: [option("Pão de arroz", undefined, 1.5, 1.5)] })],
    });
    expect(items(paper(order([old], 11)))).toEqual([
      row("1x Hambúrguer", "R$ 11,00"),
      row("   + Queijo extra", "R$ 2,00"),
      "   Sem glúten",
      row("      + Pão de arroz", "R$ 1,50"),
      "   sem cebola",
    ]);
  });

  it("prints a line of quantity above 1 with one total and no amounts below it", () => {
    const two = line("Hambúrguer clássico", 9, 23, {
      quantity: 2,
      removed: without("Alface"),
      modifiers: [option("Queijo extra", "INGM", 1.25, 2.5, { quantity: 2 })],
    });
    expect(items(paper(order([two], 23)))).toEqual([
      "2x Hambúrguer clássico  R$ 23,00",
      "   Sem: Alface",
      "   Com:",
      "   + 2x Queijo extra",
    ]);
  });
});

describe("identical lines fold into one block (rules 10 and 11)", () => {
  it("shows the total of the units under the unit total of a block with a bill", () => {
    const p = paper(
      order([burger(), burger(), burger()].map((l) => ({ ...l, removed: without("Alface") })), 34.5),
    );
    expect(items(p)).toEqual([
      "3x Hambúrguer clássico   R$ 8,50",
      "   Sem: Alface",
      "   Com:",
      "   + 2x Queijo extra     R$ 3,00",
      "   + Molho barbecue      R$ 0,00",
      "   Total de cada        R$ 11,50",
      "   3 x R$ 11,50         R$ 34,50",
    ]);
    expect(rowOf(p, "   Total de cada        R$ 11,50").spans).toEqual([{ text: "   Total de cada        R$ 11,50", bold: true }]);
    expect(rowOf(p, "   3 x R$ 11,50         R$ 34,50").spans[0].bold).toBe(true);
  });

  it("shows no amount beside the name of a block with no bill", () => {
    const pao = () => line("Pão na chapa", 5.2, 5.2, { removed: without("Manteiga") });
    const p = paper(order([pao(), pao()], 10.4));
    expect(items(p)).toEqual(["2x Pão na chapa", "   Sem: Manteiga", "   2 x R$ 5,20          R$ 10,40"]);
    expect(rowOf(p, "   2 x R$ 5,20          R$ 10,40").spans).toEqual([{ text: "   2 x R$ 5,20          R$ 10,40", bold: true }]);
  });

  it("folds into the position of the first, whether or not the others are next to it", () => {
    const a = () => line("Pão na chapa", 5.2, 5.2, { removed: without("Manteiga") });
    const b = () => line("Café", 4, 4, { removed: without("Açúcar") });
    expect(items(paper(order([a(), b(), a()], 14.4)))).toEqual([
      "2x Pão na chapa",
      "   Sem: Manteiga",
      "   2 x R$ 5,20          R$ 10,40",
      "",
      row("1x Café", "R$ 4,00"),
      "   Sem: Açúcar",
    ]);
  });

  it("keeps lines apart that differ in price, removed ingredients, notes or a nested option", () => {
    const base = () => line("Pão na chapa", 5.2, 5.2, { removed: without("Manteiga") });
    const variants: Line[] = [
      { ...base(), price: 5 },
      { ...base(), total: 5.3 },
      { ...base(), removed: without("Queijo") },
      { ...base(), specialNotes: "bem passado" },
      { ...base(), total: 6.2, modifiers: [option("Ovo", "MODI", 1, 1, { modifiers: [option("Mole", "MODI", 0, 0)] })] },
      { ...base(), total: 6.2, modifiers: [option("Ovo", "MODI", 1, 1, { modifiers: [option("Duro", "MODI", 0, 0)] })] },
    ];
    const p = paper(order([base(), ...variants], 30));
    expect(text(p).filter((t) => t.startsWith("1x Pão") || t.startsWith("2x Pão"))).toHaveLength(7);
  });

  it("does not fold a line of quantity above 1", () => {
    const two = () => line("Café", 4, 8, { quantity: 2 });
    expect(items(paper(order([two(), two()], 16)))).toEqual([
      row("2x Café", "R$ 8,00"),
      "",
      row("2x Café", "R$ 8,00"),
    ]);
  });

  it("folds a line with no option kinds as a line with no bill", () => {
    const old = () => line("Hambúrguer", 9, 11, { modifiers: [option("Queijo extra", undefined, 2, 2)] });
    expect(items(paper(order([old(), old()], 22)))).toEqual([
      "2x Hambúrguer",
      row("   + Queijo extra", "R$ 2,00"),
      row("   2 x R$ 11,00", "R$ 22,00"),
    ]);
  });

  it("puts the total of the units on its own row when it does not fit", () => {
    const pao = () => line("Pão", 1000000, 1000000.5, { removed: without("Manteiga") });
    const rows = items(paper(order([pao(), pao()], 2000001)));
    expect(rows.slice(-2)).toEqual(["   2 x R$ 1.000.000,50", row("", "R$ 2.000.001,00")]);
  });
});
