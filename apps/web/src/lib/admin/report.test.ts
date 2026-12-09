import { describe, expect, it } from "vitest";

import { formatMoney } from "@/lib/format/money";

import { takeOutLine } from "./report";

describe("takeOutLine (contract 2.3.0)", () => {
  it("says how many take-out orders and their revenue", () => {
    expect(takeOutLine({ takeOutCount: 3, takeOutRevenue: 41.5 })).toBe(`Para levar: 3 pedidos, ${formatMoney(41.5)}`);
  });

  it("says one order in the singular, and zero plainly", () => {
    expect(takeOutLine({ takeOutCount: 1, takeOutRevenue: 7 })).toBe(`Para levar: 1 pedido, ${formatMoney(7)}`);
    expect(takeOutLine({ takeOutCount: 0, takeOutRevenue: 0 })).toBe(`Para levar: 0 pedidos, ${formatMoney(0)}`);
  });
});
