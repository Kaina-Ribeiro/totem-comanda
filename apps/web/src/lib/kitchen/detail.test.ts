import { describe, expect, it } from "vitest";

import { changeLabel, historyRows, timesLine } from "./detail";
import type { KitchenOrder } from "./order";


// 10:30 in São Paulo is 13:30 UTC.
const at = (hhmm: string) =>
  `2026-11-04T${String(Number(hhmm.slice(0, 2)) + 3).padStart(2, "0")}:${hhmm.slice(3)}:00Z`;

function order(partial: Partial<KitchenOrder>): KitchenOrder {
  return {
    number: "20261104-0041",
    customerCheckNumber: "41",
    orderType: "DINEIN",
    status: "PAID",
    placedAt: at("10:30"),
    version: 1,
    history: [{ status: "PAID", at: at("10:30"), by: "KIOSK" }],
    basketId: "B-1",
    subTotal: 0,
    tax: 0,
    total: 0,
    orderItems: [],
    ...partial,
  };
}

describe("changeLabel", () => {
  it("names forward moves, steps back and who made them", () => {
    const paid = { status: "PAID", at: at("10:30"), by: "KIOSK" } as const;
    const prep = {
      status: "PREPARING",
      at: at("10:33"),
      by: "KITCHEN",
    } as const;
    expect(changeLabel(paid, undefined)).toBe("Pago no totem");
    expect(changeLabel(prep, paid)).toBe("Começou na cozinha");
    expect(changeLabel({ ...paid, by: "KITCHEN" }, prep)).toBe("Voltou para Novos");
    expect(changeLabel({ status: "CANCELLED", at: at("10:40"), by: "OWNER" }, prep)).toBe(
      "Cancelado pela dona",
    );
  });
});

describe("historyRows", () => {
  it("ends with a late 'now' row while the order is still being made", () => {
    const o = order({
      status: "PREPARING",
      history: [
        { status: "PAID", at: at("10:30"), by: "KIOSK" },
        { status: "PREPARING", at: at("10:33"), by: "KITCHEN" },
      ],
    });
    expect(historyRows(o, Date.parse(at("10:42")))).toEqual([
      { time: "10:30", label: "Pago no totem", tone: "done" },
      { time: "10:33", label: "Começou na cozinha", tone: "done" },
      {
        time: "Agora",
        label: "12 min esperando, passou do tempo",
        tone: "late",
      },
    ]);
  });

  it("has no 'now' row once the order is ready", () => {
    const o = order({ status: "READY" });
    expect(historyRows(o, Date.parse(at("10:42"))).at(-1)?.time).toBe("10:30");
  });
});

describe("timesLine", () => {
  it("uses the last start after a step back", () => {
    const o = order({
      status: "PREPARING",
      history: [
        { status: "PAID", at: at("10:30"), by: "KIOSK" },
        { status: "PREPARING", at: at("10:31"), by: "KITCHEN" },
        { status: "PAID", at: at("10:32"), by: "KITCHEN" },
        { status: "PREPARING", at: at("10:33"), by: "KITCHEN" },
      ],
    });
    expect(timesLine(o)).toBe("Pago no totem às 10:30 · começou às 10:33");
  });
});

describe("table orders", () => {
  const placed = { status: "PLACED", at: at("10:30"), by: "WAITER" } as const;
  const table = order({ status: "PLACED", tableNumber: "7", basketId: undefined, history: [placed] });

  it("says the waiter placed it", () => {
    expect(changeLabel(placed, undefined)).toBe("Lançado pelo garçom");
    expect(changeLabel({ status: "PREPARING", at: at("10:33"), by: "KITCHEN" }, placed)).toBe(
      "Começou na cozinha",
    );
    expect(timesLine(table)).toBe("Lançado pelo garçom às 10:30");
  });

  it("counts the wait while it is new", () => {
    expect(historyRows(table, Date.parse(at("10:33"))).at(-1)).toMatchObject({
      time: "Agora",
      label: "3 min esperando",
    });
  });
});

describe("counter orders", () => {
  const paid = { status: "PAID", at: at("10:30"), by: "WAITER" } as const;
  const counter = order({ basketId: undefined, history: [paid] });

  it("says it was paid at the counter", () => {
    expect(changeLabel(paid, undefined)).toBe("Pago no balcão");
    expect(timesLine(counter)).toBe("Pago no balcão às 10:30");
  });

  it("keeps the usual label when a counter order steps back to Novos", () => {
    const prep = { status: "PREPARING", at: at("10:33"), by: "KITCHEN" } as const;
    expect(changeLabel({ ...paid, at: at("10:35") }, prep)).toBe("Voltou para Novos pelo garçom");
  });
});
