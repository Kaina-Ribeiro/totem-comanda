import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyScenario, now } from "../state";
import { key, type S } from "./http";
import {
  applyDiscount,
  businessDay,
  cancelDiscount,
  cancelOrder,
  closeDay,
  createTotals,
  dailyReport,
  moveOrder,
  openOrders,
  placeTableOrder,
  submitOrder,
} from "./orders";
import { createPayment, forceOutcome, sweep } from "./payments";
import { v2 } from "./state";

const DEVICE = "KIOSK-TBT-001";
const later = (ms: number) => new Date(now().getTime() + ms);

const burger: S["OrderItem"] = { id: "1001", quantity: 1, uniqueId: 1 };
const cola: S["OrderItem"] = {
  id: "2001",
  quantity: 1,
  uniqueId: 2,
  modifiers: [{ id: "2001-L", quantity: 1, uniqueId: 3, parentId: 2, position: 2, modifierType: "SIZE" }],
};

function basket(items: S["OrderItem"][] = [burger, cola]) {
  const reply = createTotals({ orderType: "DINEIN", items }, DEVICE, "pt-BR");
  expect(reply.status).toBe(200);
  return reply.body as S["TotalsResponse"];
}

function pay(totals: S["TotalsResponse"], method: "PIX" | "CARD" = "PIX") {
  const reply = createPayment({ basketId: totals.basketId, method, amount: totals.total }, DEVICE);
  expect(reply.status).toBe(201);
  return v2().payments.get((reply.body as S["PaymentSession"]).id)!;
}

const submit = (totals: S["TotalsResponse"], session: S["PaymentSession"]) =>
  submitOrder(
    {
      basketId: totals.basketId,
      orderType: "DINEIN",
      items: [burger, cola],
      payments: [{ tenderId: session.tenderId, tenderRef: session.tenderRef, amount: session.amount }],
    },
    DEVICE,
    "KIOSK",
  );

describe("payments and orders (SPEC 4.6)", () => {
  beforeEach(() => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    applyScenario("afternoon");
  });
  afterEach(() => {
    delete process.env.MOCK_PAYMENT_OUTCOME;
  });

  it("an order needs an approved payment", () => {
    const totals = basket();
    const session = pay(totals);
    expect(submit(totals, session)).toMatchObject({ status: 409, body: { code: "PAYMENT_NOT_APPROVED" } });
  });

  it("places an approved Pix order with a daily number", () => {
    const totals = basket();
    const session = pay(totals);
    forceOutcome(session, "APPROVED");
    const reply = submit(totals, session);
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      customerCheckNumber: "42",
      status: "PAID",
      version: 1,
      total: 12.7,
      history: [{ status: "PAID", by: "KIOSK" }],
    });
  });

  it("kiosk and webhook race make one order", () => {
    const totals = basket();
    const session = pay(totals);
    forceOutcome(session, "APPROVED");
    const first = submit(totals, session);
    sweep(later(60_000));
    const again = submit(totals, session);
    expect(again.status).toBe(200);
    expect((again.body as S["SubmitOrderResponse"]).number).toBe((first.body as S["SubmitOrderResponse"]).number);
    expect(v2().orders.size).toBe(1);
  });

  it("the webhook places the order when the kiosk never calls", () => {
    const totals = basket();
    const session = pay(totals);
    forceOutcome(session, "APPROVED");
    sweep(later(60_000));
    const [order] = v2().orders.values();
    expect(order).toMatchObject({ basketId: totals.basketId, history: [{ by: "SYSTEM" }] });
  });

  it("a price change after totals is BASKET_CHANGED", () => {
    const totals = basket();
    (v2().entities.get(key("ITEM", "1001")) as S["PosEntityItem"]).price = 10;
    const reply = createPayment({ basketId: totals.basketId, method: "PIX", amount: totals.total }, DEVICE);
    expect(reply).toMatchObject({ status: 409, body: { code: "BASKET_CHANGED" } });
  });

  it("an item turned unavailable after totals is BASKET_CHANGED", () => {
    const totals = basket();
    (v2().entities.get(key("ITEM", "1001")) as S["PosEntityItem"]).available = false;
    const reply = createPayment({ basketId: totals.basketId, method: "PIX", amount: totals.total }, DEVICE);
    expect(reply).toMatchObject({ status: 409, body: { code: "BASKET_CHANGED" } });
  });

  it("late approval after expiry is PAYMENT_EXPIRED and needs a refund", () => {
    const totals = basket();
    const session = pay(totals);
    sweep(later(5 * 60_000 + 1));
    expect(session.status).toBe("EXPIRED");
    expect(forceOutcome(session, "APPROVED", later(5 * 60_000 + 2))).toMatchObject({
      status: 409,
      body: { code: "PAYMENT_EXPIRED" },
    });
    expect(v2().refunds).toEqual([expect.objectContaining({ paymentId: session.id, reason: "APPROVED_AFTER_EXPIRY" })]);
    expect(submit(totals, session)).toMatchObject({ status: 409, body: { code: "PAYMENT_EXPIRED" } });
  });

  it("a second payment on a paid basket is BASKET_ALREADY_PAID", () => {
    const totals = basket();
    forceOutcome(pay(totals), "APPROVED");
    const reply = createPayment({ basketId: totals.basketId, method: "CARD", amount: totals.total }, DEVICE);
    expect(reply).toMatchObject({ status: 409, body: { code: "BASKET_ALREADY_PAID" } });
  });

  it("a new session cancels the pending one; paying the old QR later is flagged for refund", () => {
    const totals = basket();
    const first = pay(totals);
    pay(totals);
    expect(first.status).toBe("CANCELLED");
    expect(forceOutcome(first, "APPROVED").status).toBe(409);
    expect(v2().refunds[0]).toMatchObject({ paymentId: first.id, reason: "SECOND_PAYMENT" });
  });

  it("a declined card cannot be placed", () => {
    const totals = basket();
    const session = pay(totals, "CARD");
    expect(session).toMatchObject({ terminalId: "MOCK-POINT-001", tenderId: "MP_POINT" });
    forceOutcome(session, "DECLINED");
    expect(submit(totals, session)).toMatchObject({ status: 409, body: { code: "PAYMENT_DECLINED" } });
  });

  it("MOCK_PAYMENT_OUTCOME approves by itself after the delay", () => {
    process.env.MOCK_PAYMENT_OUTCOME = "APPROVED";
    const session = pay(basket());
    sweep(later(1000));
    expect(session.status).toBe("PENDING");
    sweep(later(3001));
    expect(session.status).toBe("APPROVED");
  });
});

describe("take-out orders (contract 2.3.0)", () => {
  beforeEach(() => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    applyScenario("afternoon");
  });
  afterEach(() => {
    delete process.env.MOCK_PAYMENT_OUTCOME;
  });

  const paidBasket = (orderType: "DINEIN" | "TAKE_OUT") => {
    const totals = createTotals({ orderType, items: [burger] }, DEVICE, "pt-BR").body as S["TotalsResponse"];
    const session = pay(totals);
    forceOutcome(session, "APPROVED");
    return { totals, session };
  };
  const place = (totals: S["TotalsResponse"], session: S["PaymentSession"], orderType: S["OrderType"]) =>
    submitOrder(
      {
        basketId: totals.basketId,
        orderType,
        items: [burger],
        payments: [{ tenderId: session.tenderId, tenderRef: session.tenderRef, amount: session.amount }],
      },
      DEVICE,
      "KIOSK",
    );

  it("places a take-out order with the stored type", () => {
    const { totals, session } = paidBasket("TAKE_OUT");
    const reply = place(totals, session, "TAKE_OUT");
    expect(reply).toMatchObject({ status: 201, body: { orderType: "TAKE_OUT" } });
    expect(openOrders().map((o) => o.orderType)).toEqual(["TAKE_OUT"]);
  });

  const changed = { status: 409, body: { code: "BASKET_CHANGED" } };

  it("an order type that differs from the charged one is BASKET_CHANGED", () => {
    const { totals, session } = paidBasket("TAKE_OUT");
    expect(place(totals, session, "DINEIN")).toMatchObject(changed);
    expect(v2().orders.size).toBe(0);
  });

  it("the charged type stays when the basket is priced again after the payment started", () => {
    const { totals, session } = paidBasket("TAKE_OUT");
    // Same prices for both types here, so only the type differs.
    createTotals({ basketId: totals.basketId, orderType: "DINEIN", items: [burger] }, DEVICE, "pt-BR");
    expect(v2().baskets.get(totals.basketId)!.request.orderType).toBe("DINEIN");
    expect(place(totals, session, "DINEIN")).toMatchObject(changed);
    expect(place(totals, session, "TAKE_OUT")).toMatchObject({ status: 201, body: { orderType: "TAKE_OUT" } });
  });

  it("a replay of a placed basket with another type is BASKET_CHANGED; with its type, the order", () => {
    const { totals, session } = paidBasket("TAKE_OUT");
    const first = place(totals, session, "TAKE_OUT").body as S["SubmitOrderResponse"];
    expect(place(totals, session, "DINEIN")).toMatchObject(changed);
    expect(place(totals, session, "TAKE_OUT")).toMatchObject({ status: 200, body: { number: first.number } });
  });

  it("any other order type is ORDER_TYPE_UNAVAILABLE on totals, coupon apply and orders", () => {
    const { totals, session } = paidBasket("DINEIN");
    const unavailable = { status: 422, body: { code: "ORDER_TYPE_UNAVAILABLE" } };
    expect(place(totals, session, "DELIVERY")).toMatchObject(unavailable);
    expect(createTotals({ orderType: "PICKUP", items: [burger] }, DEVICE, "pt-BR")).toMatchObject(unavailable);
    const discount = { basketId: totals.basketId, orderType: "DELIVERY" as const, items: [burger] };
    expect(applyDiscount({ ...discount, awards: [{ id: "BEMVINDO10", type: "CODE" }] }, DEVICE, "pt-BR")).toMatchObject(
      unavailable,
    );
  });

  it("coupon cancel ignores the request's type and re-prices the stored basket", () => {
    const totals = createTotals({ orderType: "TAKE_OUT", items: [burger] }, DEVICE, "pt-BR").body as S["TotalsResponse"];
    const discount = { basketId: totals.basketId, items: [burger] };
    applyDiscount({ ...discount, orderType: "TAKE_OUT", awards: [{ id: "BEMVINDO10", type: "CODE" }] }, DEVICE, "pt-BR");
    const reply = cancelDiscount({ ...discount, orderType: "DELIVERY", codesToRemove: ["BEMVINDO10"] }, DEVICE);
    expect(reply.status).toBe(204);
    const basket = v2().baskets.get(totals.basketId)!;
    expect(basket).toMatchObject({ couponCode: null, request: { orderType: "TAKE_OUT" }, totals: { discount: 0 } });
  });

  it("the webhook places the order with the basket's type", () => {
    paidBasket("TAKE_OUT");
    sweep(later(60_000));
    expect([...v2().orders.values()].map((o) => o.orderType)).toEqual(["TAKE_OUT"]);
  });

  it("the daily report splits out take-out orders, without cancelled ones", () => {
    for (const type of ["DINEIN", "TAKE_OUT", "TAKE_OUT"] as const) {
      const { totals, session } = paidBasket(type);
      place(totals, session, type);
    }
    const cancelled = [...v2().orders.values()].find((o) => o.orderType === "TAKE_OUT")!;
    cancelOrder(cancelled.number);
    const report = dailyReport(businessDay(now()));
    expect(report).toMatchObject({ ordersCount: 2, revenue: 19, takeOutCount: 1, takeOutRevenue: 9.5, cancelledCount: 1 });
  });
});

describe("table orders (waiter app support)", () => {
  beforeEach(() => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    applyScenario("afternoon");
  });
  afterEach(() => {
    delete process.env.MOCK_PAYMENT_OUTCOME;
  });

  const items = [burger];
  const placed = (reply: { body?: unknown }) => reply.body as S["SubmitOrderResponse"];

  it("a table order is PLACED by WAITER, with its table and no basket", () => {
    const reply = placeTableOrder("7", items);
    expect(reply).toMatchObject({
      status: 201,
      body: { status: "PLACED", tableNumber: "7", version: 1, history: [{ status: "PLACED", by: "WAITER" }] },
    });
    expect(reply.body).not.toHaveProperty("basketId");
    expect(reply.body).not.toHaveProperty("deviceId");
    expect(placed(reply)).toMatchObject({ orderType: "DINEIN", total: 9.5, orderItems: [{ id: "1001" }] });
    expect(openOrders().map((o) => o.status)).toContain("PLACED");
    expect(v2().baskets.size).toBe(0);
  });

  it("an unknown table is TABLE_NOT_FOUND", () => {
    expect(placeTableOrder("99", items)).toMatchObject({ status: 404, body: { code: "TABLE_NOT_FOUND" } });
    expect(v2().orders.size).toBe(0);
  });

  it("a table order moves like a paid one and shares the daily numbers", () => {
    const totals = basket();
    const session = pay(totals);
    forceOutcome(session, "APPROVED");
    expect(placed(submit(totals, session)).customerCheckNumber).toBe("42");

    const table = placed(placeTableOrder("7", items));
    expect(table.customerCheckNumber).toBe("43");
    expect(moveOrder(table.number, { status: "COLLECTED" })).toMatchObject({
      status: 409,
      body: { code: "INVALID_STATUS_TRANSITION" },
    });
    expect(moveOrder(table.number, { status: "READY" })).toMatchObject({ status: 200, body: { status: "READY" } });

    const other = placed(placeTableOrder("8", items));
    expect(moveOrder(other.number, { status: "PREPARING" })).toMatchObject({ status: 200, body: { version: 2 } });
  });

  it("a table order cannot be cancelled; closing the day takes it", () => {
    const table = placed(placeTableOrder("7", items));
    expect(cancelOrder(table.number)).toMatchObject({ status: 409, body: { code: "INVALID_STATUS_TRANSITION" } });
    expect(closeDay()).toBe(1);
    expect(v2().orders.get(table.number)?.status).toBe("NOT_COLLECTED");
  });
});
