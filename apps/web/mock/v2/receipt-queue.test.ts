import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Request } from "../http";
import { applyScenario, now } from "../state";
import { key, type S } from "./http";
import { createTotals, placeTableOrder, submitOrder } from "./orders";
import { createPayment, forceOutcome, sweep } from "./payments";
import { confirmReceipt, nextReceipt } from "./receipt";
import { guestRoutes } from "./routes-guest";
import { v2 } from "./state";

const KIOSK = "KIOSK-TBT-001";
const OTHER = "KIOSK-TBT-002";
const MINUTE = 60_000;
const RULE = "-".repeat(32);
const row = (left: string, amount: string) => left + " ".repeat(32 - left.length - amount.length) + amount;
const later = (ms: number) => new Date(now().getTime() + ms);

const burger: S["OrderItem"] = { id: "1001", quantity: 1, uniqueId: 1 };
const cola: S["OrderItem"] = {
  id: "2001",
  quantity: 1,
  uniqueId: 2,
  modifiers: [{ id: "2001-L", quantity: 1, uniqueId: 3, parentId: 2, position: 2, modifierType: "SIZE" }],
};

/** A paid basket of `items`, not yet placed. */
function paid(items: S["OrderItem"][] = [burger], method: "PIX" | "CARD" = "CARD", deviceId = KIOSK) {
  const totals = createTotals({ orderType: "DINEIN", items }, deviceId, "pt-BR").body as S["TotalsResponse"];
  const reply = createPayment({ basketId: totals.basketId, method, amount: totals.total }, deviceId);
  expect(reply.status).toBe(201);
  const session = v2().payments.get((reply.body as S["PaymentSession"]).id)!;
  forceOutcome(session, "APPROVED");
  return { totals, session, items, deviceId };
}

const place = ({ totals, session, items, deviceId }: ReturnType<typeof paid>, at?: Date) =>
  submitOrder(
    {
      basketId: totals.basketId,
      orderType: "DINEIN",
      items,
      payments: [{ tenderId: session.tenderId, tenderRef: session.tenderRef, amount: session.amount }],
    },
    deviceId,
    "KIOSK",
    at,
  );

/** Places one order and answers its number. */
const placed = (items?: S["OrderItem"][], method?: "PIX" | "CARD", deviceId?: string) =>
  (place(paid(items, method, deviceId)).body as S["SubmitOrderResponse"]).number;

const rows = (paper: unknown) => (paper as S["ReceiptPaper"]).rows.map((r) => r.spans.map((s) => s.text).join(""));

describe("the guest paper queue", () => {
  beforeEach(() => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    applyScenario("afternoon");
    v2().receipts.length = 0;
  });
  afterEach(() => {
    delete process.env.MOCK_PAYMENT_OUTCOME;
    vi.restoreAllMocks();
  });

  it("answers 204 when nothing waits", () => {
    expect(nextReceipt(KIOSK)).toEqual({ status: 204 });
  });

  it("queues a paper for the device that placed a new order, and serves it", () => {
    const number = placed([burger, cola], "CARD");
    const reply = nextReceipt(KIOSK);
    expect(reply.status).toBe(200);
    expect((reply.body as S["ReceiptPaper"]).orderNumber).toBe(number);
    expect(rows(reply.body)).toEqual(expect.arrayContaining(["Pago com cartão", "Não é documento fiscal"]));
  });

  it("says Pix for a Pix order", () => {
    placed([burger], "PIX");
    expect(rows(nextReceipt(KIOSK).body)).toContain("Pago com Pix");
  });

  it("queues one paper per order, and none for a replay of the same basket", () => {
    const order = paid();
    place(order);
    expect(place(order).status).toBe(200);
    expect(v2().receipts).toHaveLength(1);
  });

  it("queues the order the webhook places, for the basket's device", () => {
    paid();
    sweep(later(60_000));
    expect(v2().receipts).toEqual([expect.objectContaining({ deviceId: KIOSK })]);
  });

  it("queues nothing for a table order", () => {
    expect(placeTableOrder("7", [burger]).status).toBe(201);
    expect(v2().receipts).toHaveLength(0);
  });

  it("offers the oldest paper first, and the same one until it is confirmed", () => {
    const first = placed();
    const second = placed();
    expect((nextReceipt(KIOSK).body as S["ReceiptPaper"]).orderNumber).toBe(first);
    expect((nextReceipt(KIOSK).body as S["ReceiptPaper"]).orderNumber).toBe(first);
    expect(confirmReceipt(first, KIOSK)).toEqual({ status: 204 });
    expect((nextReceipt(KIOSK).body as S["ReceiptPaper"]).orderNumber).toBe(second);
    confirmReceipt(second, KIOSK);
    expect(nextReceipt(KIOSK)).toEqual({ status: 204 });
  });

  it("serves a device only its own papers", () => {
    placed();
    expect(nextReceipt(OTHER)).toEqual({ status: 204 });
  });

  it("offers a paper just under 10 minutes old and not one of 10 minutes", () => {
    placed();
    expect(nextReceipt(KIOSK, later(10 * MINUTE - 1)).status).toBe(200);
    expect(nextReceipt(KIOSK, later(10 * MINUTE))).toEqual({ status: 204 });
  });

  it("skips an old paper and serves the next one that is still fresh", () => {
    placed();
    placed();
    const [old, fresh] = v2().receipts;
    old.createdAt -= 11 * MINUTE;
    expect((nextReceipt(KIOSK).body as S["ReceiptPaper"]).orderNumber).toBe(fresh.orderNumber);
  });

  it("confirms again with 204, also past 10 minutes", () => {
    const number = placed();
    expect(confirmReceipt(number, KIOSK)).toEqual({ status: 204 });
    expect(confirmReceipt(number, KIOSK)).toEqual({ status: 204 });
    const late = placed();
    v2().receipts.at(-1)!.createdAt -= 30 * MINUTE;
    expect(confirmReceipt(late, KIOSK)).toEqual({ status: 204 });
  });

  it("answers NOT_FOUND to confirm an unknown order or another device's", () => {
    const number = placed();
    for (const [target, device] of [["20260101-0001", KIOSK], [number, OTHER]]) {
      expect(confirmReceipt(target, device)).toMatchObject({ status: 404, body: { code: "NOT_FOUND" } });
    }
    expect(nextReceipt(KIOSK).status).toBe(200);
  });

  it("never fails an order over its paper: a paper that cannot be built is logged and skipped", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = placed();
    const good = placed();
    v2().orders.get(broken)!.placedAt = "not a date";
    expect((nextReceipt(KIOSK).body as S["ReceiptPaper"]).orderNumber).toBe(good);
    expect(error).toHaveBeenCalledWith(expect.stringContaining(broken), expect.any(RangeError));
    confirmReceipt(good, KIOSK);
    expect(nextReceipt(KIOSK)).toEqual({ status: 204 });
  });

  it("clears with the scenario", () => {
    placed();
    applyScenario("afternoon");
    expect(nextReceipt(KIOSK)).toEqual({ status: 204 });
  });

  it("builds the paper from the order as it was priced, so the rows add up to the total", () => {
    (v2().entities.get(key("MODIFIERS", "M-EXTRAS")) as S["PosEntityModifier"]).modifierType = "INGM";
    const withCheese: S["OrderItem"] = {
      ...burger,
      modifiers: [{ id: "X-CHEESE", quantity: 2, uniqueId: 4, parentId: 1, position: 1 }],
    };
    placed([withCheese, cola]);
    const lines = rows(nextReceipt(KIOSK).body);
    expect(lines[0]).toBe("A Casa do Pastel");
    expect(lines.slice(3)).toEqual([
      "PEDIDO",
      expect.stringMatching(/^\d+$/),
      RULE,
      row("1x Hambúrguer clássico", "R$ 9,50"),
      "   Sem: Alface, Tomate",
      "   Com:",
      row("   + 2x Queijo extra", "R$ 2,00"),
      row("   Total do item", "R$ 11,50"),
      "",
      row("1x Refrigerante de cola", "R$ 3,20"),
      "   Grande",
      RULE,
      row("TOTAL", "R$ 14,70"),
      "Pago com cartão",
      RULE,
      "Não é documento fiscal",
    ]);
  });
});

describe("the receipt routes", () => {
  beforeEach(() => applyScenario("afternoon"));

  const call = (method: string, path: string, token?: string) => {
    const [, pattern, handler] = guestRoutes.find(([m, p]) => m === method && p.test(path))!;
    const req: Request = {
      method,
      path,
      query: new URLSearchParams(),
      headers: token ? { authorization: `Bearer ${token}` } : {},
      raw: Buffer.alloc(0),
      body: null,
      ip: "127.0.0.1",
    };
    return handler(req, pattern.exec(path)!.slice(1));
  };
  const signIn = (deviceId: string, deviceSecret: string) => {
    const [, , handler] = guestRoutes.find(([m, p]) => m === "POST" && p.test("/v2/devices/auth"))!;
    const reply = handler(
      { method: "POST", path: "/v2/devices/auth", query: new URLSearchParams(), headers: {}, raw: Buffer.alloc(0), body: { deviceId, deviceSecret }, ip: "" },
      [],
    );
    return (reply.body as S["DeviceToken"]).accessToken;
  };

  it("needs the device's token", () => {
    expect(call("GET", "/v2/receipts/next")).toMatchObject({ status: 401, body: { code: "UNAUTHORIZED" } });
    expect(call("POST", "/v2/receipts/20261224-0001/printed")).toMatchObject({ status: 401 });
  });

  it("refuses a kitchen device: the paper is the kiosk's", () => {
    const token = signIn("KITCHEN-TBT-001", "kitchen-s3cr3t");
    expect(call("GET", "/v2/receipts/next", token)).toMatchObject({ status: 401, body: { code: "UNAUTHORIZED" } });
    expect(call("POST", "/v2/receipts/20261224-0001/printed", token)).toMatchObject({ status: 401, body: { code: "UNAUTHORIZED" } });
  });

  it("serves the signed-in kiosk its paper and takes the confirmation", () => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    const number = placed();
    delete process.env.MOCK_PAYMENT_OUTCOME;
    const token = signIn(KIOSK, "s3cr3t-from-provisioning");
    const next = call("GET", "/v2/receipts/next", token);
    expect(next.status).toBe(200);
    expect(call("POST", `/v2/receipts/${number}/printed`, token)).toEqual({ status: 204 });
    expect(call("GET", "/v2/receipts/next", token)).toEqual({ status: 204 });
  });
});
