import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyScenario, state } from "../state";
import { call, kitchenToken, ownerToken } from "./call-route";
import { key, type S } from "./http";
import { createTotals, moveOrder, placeTableOrder, submitOrder } from "./orders";
import { createPayment, forceOutcome } from "./payments";
import { v2 } from "./state";

const KIOSK = "KIOSK-TBT-001";
const DAY = 24 * 60 * 60_000;
const RULE = "-".repeat(32);

const burger: S["OrderItem"] = { id: "1001", quantity: 1, uniqueId: 1 };
const cola: S["OrderItem"] = {
  id: "2001",
  quantity: 2,
  uniqueId: 2,
  modifiers: [{ id: "2001-L", quantity: 1, uniqueId: 3, parentId: 2, position: 2, modifierType: "SIZE" }],
};

let owner: string;
let kitchen: string;

const environment = (id: string, name: string, printTickets = true, paperColumns = 32) =>
  call("PUT", `/v2/admin/environments/${id}`, { token: owner, body: { id, name, paperColumns, printTickets } });

/** Stored on the item directly: the item route's rules are environments.test.ts's. */
const route = (itemId: string, environmentIds: string[], type: S["PosEntityType"] = "ITEM") => {
  (v2().entities.get(key(type, itemId)) as S["PosEntityItem"]).environmentIds = environmentIds;
};

const nextReply = (environmentId: string) =>
  call("GET", `/v2/kitchen/tickets/next?environmentId=${environmentId}`, { token: kitchen });
const next = (environmentId: string) => nextReply(environmentId).body as S["EnvironmentTicket"];
const confirm = (ticketId: string) => call("POST", `/v2/kitchen/tickets/${ticketId}/printed`, { token: kitchen });

const tableOrder = (items: S["OrderItem"][] = [burger]) =>
  placeTableOrder("7", items).body as S["SubmitOrderResponse"];

function kioskOrder(items: S["OrderItem"][], orderType: S["OrderType"] = "DINEIN") {
  const totals = createTotals({ orderType, items }, KIOSK, "pt-BR").body as S["TotalsResponse"];
  const session = v2().payments.get(
    (createPayment({ basketId: totals.basketId, method: "PIX", amount: totals.total }, KIOSK).body as S["PaymentSession"]).id,
  )!;
  forceOutcome(session, "APPROVED");
  const body: S["SubmitOrderRequest"] = {
    basketId: totals.basketId,
    orderType,
    items,
    payments: [{ tenderId: session.tenderId, tenderRef: session.tenderRef, amount: session.amount }],
  };
  return { body, order: submitOrder(body, KIOSK, "KIOSK").body as S["SubmitOrderResponse"] };
}

describe("the environment ticket queue", () => {
  beforeEach(() => {
    process.env.MOCK_PAYMENT_OUTCOME = "NONE";
    applyScenario("afternoon");
    owner = ownerToken();
    kitchen = kitchenToken();
    environment("COZINHA", "Cozinha");
    environment("BAR", "Bar");
    route("2001", ["BAR"], "SIZED_ITEM");
  });
  afterEach(() => {
    delete process.env.MOCK_PAYMENT_OUTCOME;
  });

  it("queues one ticket per environment with the lines of its own products, for a kiosk order", () => {
    const { order } = kioskOrder([burger, cola]);
    expect(nextReply("COZINHA").status).toBe(200);
    expect(next("COZINHA")).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      orderNumber: order.number,
      environmentId: "COZINHA",
      paperColumns: 32,
      title: `PEDIDO ${order.customerCheckNumber}`,
      text: ["            COZINHA", "             TOTEM", RULE, "1x Hambúrguer clássico", RULE, "  Este pedido também tem: BAR"].join("\n"),
    });
    expect(next("BAR").text).toBe(
      ["              BAR", "             TOTEM", RULE, "2x Refrigerante de cola", RULE, "Este pedido também tem: COZINHA"].join("\n"),
    );
  });

  it("names the other environments with COZINHA first, joined by commas", () => {
    environment("BAR", "Bar", true, 48); // 48 columns keep the last line whole.
    environment("COPA", "Copa");
    route("1001", ["COPA", "COZINHA"]);
    tableOrder([burger, cola]);
    expect(next("BAR").text.split("\n").at(-1)).toBe("     Este pedido também tem: COZINHA, COPA");
  });

  it("queues for a table order, with its table", () => {
    const order = tableOrder();
    expect(next("COZINHA")).toMatchObject({
      orderNumber: order.number,
      text: ["            COZINHA", "             MESA 7", RULE, "1x Hambúrguer clássico", RULE].join("\n"),
    });
    expect(nextReply("BAR")).toEqual({ status: 204 });
  });

  it("puts a product of two environments on both tickets", () => {
    route("1001", ["COZINHA", "BAR"]);
    tableOrder();
    expect(next("COZINHA").text).toContain("1x Hambúrguer clássico");
    expect(next("BAR").text).toContain("1x Hambúrguer clássico");
  });

  it("queues nothing where printing is off, but still names that environment on the others", () => {
    environment("BAR", "Bar", false);
    tableOrder([burger, cola]);
    expect(next("COZINHA").text).toContain("Este pedido também tem: BAR");
    environment("BAR", "Bar");
    expect(nextReply("BAR")).toEqual({ status: 204 });
  });

  it("queues none for a replay of the same basket", () => {
    const { body } = kioskOrder([burger]);
    expect(submitOrder(body, KIOSK, "KIOSK").status).toBe(200);
    confirm(next("COZINHA").id);
    expect(nextReply("COZINHA")).toEqual({ status: 204 });
  });

  it("offers the oldest ticket first, and the same one until it is confirmed", () => {
    const first = tableOrder();
    const second = tableOrder();
    const ticket = next("COZINHA");
    expect(ticket.orderNumber).toBe(first.number);
    expect(next("COZINHA")).toEqual(ticket);
    expect(confirm(ticket.id)).toEqual({ status: 204 });
    expect(confirm(ticket.id)).toEqual({ status: 204 });
    expect(next("COZINHA").orderNumber).toBe(second.number);
  });

  it("answers 204 while printing is off for the environment", () => {
    tableOrder();
    environment("COZINHA", "Cozinha", false);
    expect(nextReply("COZINHA")).toEqual({ status: 204 });
    environment("COZINHA", "Cozinha");
    expect(nextReply("COZINHA").status).toBe(200);
  });

  it("does not offer the ticket of a collected order, nor of an earlier business day", () => {
    const collected = tableOrder();
    moveOrder(collected.number, { status: "READY" });
    moveOrder(collected.number, { status: "COLLECTED" });
    expect(nextReply("COZINHA")).toEqual({ status: 204 });
    tableOrder();
    state.clockOffsetMs += DAY;
    kitchen = kitchenToken();
    expect(nextReply("COZINHA")).toEqual({ status: 204 });
  });

  it("builds the text for the environment's current paper width, within it", () => {
    environment("COZINHA", "Cozinha quente dos pastéis da casa");
    (v2().entities.get(key("ITEM", "1001")) as S["PosEntityItem"]).name = "Pastel de carne seca com catupiry e cebola roxa";
    tableOrder();
    const narrow = next("COZINHA").text.split("\n");
    expect(narrow.every((line) => line.length <= 32)).toBe(true);
    expect(narrow.slice(0, 2)).toEqual([" COZINHA QUENTE DOS PASTÉIS DA", "              CASA"]);
    environment("COZINHA", "Chapa", true, 48);
    const renamed = next("COZINHA");
    expect(renamed).toMatchObject({ paperColumns: 48, text: expect.stringContaining("-".repeat(48)) });
    // The ticket was queued before the rename: it keeps the name it had then.
    expect(renamed.text.split("\n")[0].trim()).toBe("COZINHA QUENTE DOS PASTÉIS DA CASA");
    expect(renamed.text).not.toContain("CHAPA");
  });

  it("refuses an unknown environment or ticket, a missing environment and an id that is not a UUID", () => {
    expect(nextReply("COPA")).toMatchObject({ status: 404, body: { code: "NOT_FOUND" } });
    expect(call("GET", "/v2/kitchen/tickets/next", { token: kitchen })).toMatchObject({ status: 422 });
    expect(confirm("7d4f1c2a-9b1e-4a57-8f3a-2c6d5e1b0a94")).toMatchObject({ status: 404, body: { code: "NOT_FOUND" } });
    expect(confirm("nope")).toMatchObject({ status: 422, body: { code: "VALIDATION_FAILED" } });
  });

  it("needs a signed-in device", () => {
    expect(call("GET", "/v2/kitchen/tickets/next?environmentId=COZINHA")).toMatchObject({ status: 401 });
    expect(call("POST", "/v2/kitchen/tickets/x/printed")).toMatchObject({ status: 401 });
  });

  it("clears with the scenario", () => {
    tableOrder();
    applyScenario("afternoon");
    owner = ownerToken();
    kitchen = kitchenToken();
    environment("COZINHA", "Cozinha");
    expect(nextReply("COZINHA")).toEqual({ status: 204 });
  });
});
