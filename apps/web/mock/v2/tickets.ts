// One order ticket per environment (contract getNextKitchenTicket, confirmKitchenTicketPrinted),
// enough for a bench test of the counter PC's print program. A ticket for each environment with
// printing on is queued with the order; its text, a simplified version of the Core API's, is
// built when the program asks for it.

import { randomUUID } from "node:crypto";

import { ok, type Reply } from "../http.ts";
import { now } from "../state.ts";
import {
  DEFAULT_ENVIRONMENT_ID,
  environmentIdsOf,
  invalidFields,
  isItem,
  key,
  notFound,
  PRODUCT_TYPES,
  type S,
} from "./http.ts";
import { businessDay, OPEN_STATUSES } from "./orders.ts";
import { wrap } from "./receipt.ts";
import { v2, type StoredOrder } from "./state.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type TicketEntry = {
  id: string;
  orderNumber: string;
  environmentId: string;
  /** As queued: a rename changes later tickets only. */
  environmentName: string;
  /** Positions in the order's `orderItems`. */
  lineIndexes: number[];
  /** Names of the order's other environments, printing or not. */
  otherEnvironments: string[];
  printed: boolean;
};

// ------------------------------------------------------------------ queue

function environmentsOfProduct(id: string): string[] {
  const product = PRODUCT_TYPES.map((type) => v2().entities.get(key(type, id))).find(isItem);
  return product ? environmentIdsOf(product) : [DEFAULT_ENVIRONMENT_ID];
}

export function queueTickets(order: StoredOrder): void {
  const routes = (order.orderItems ?? []).map((line) => environmentsOfProduct(line.id));
  const used = v2().environments.filter((e) => routes.some((ids) => ids.includes(e.id)));
  for (const environment of used.filter((e) => e.printTickets)) {
    v2().tickets.push({
      id: randomUUID(),
      orderNumber: order.number,
      environmentId: environment.id,
      environmentName: environment.name,
      lineIndexes: routes.flatMap((ids, i) => (ids.includes(environment.id) ? [i] : [])),
      otherEnvironments: used.filter((e) => e !== environment).map((e) => e.name),
      printed: false,
    });
  }
}

/** Not printed, and its order still open and of the business day `today`. */
function offerable(ticket: TicketEntry, today: string): boolean {
  const order = v2().orders.get(ticket.orderNumber)!;
  return !ticket.printed && order.businessDate === today && OPEN_STATUSES.has(order.status);
}

/** The oldest offerable ticket of the environment; the same until it is confirmed. */
export function nextTicket(environmentId: string | null, at: Date = now()): Reply {
  if (!environmentId) return invalidFields([{ field: "environmentId", message: "is required" }]);
  const environment = v2().environments.find((e) => e.id === environmentId);
  if (!environment) return notFound();
  if (!environment.printTickets) return { status: 204 };
  const today = businessDay(at);
  const ticket = v2().tickets.find((t) => t.environmentId === environmentId && offerable(t, today));
  return ticket ? ok(paper(ticket, environment.paperColumns)) : { status: 204 };
}

export function confirmTicket(id: string): Reply {
  if (!UUID.test(id)) return invalidFields([{ field: "ticketId", message: "must be a UUID" }]);
  const ticket = v2().tickets.find((t) => t.id === id);
  if (!ticket) return notFound();
  ticket.printed = true;
  return { status: 204 };
}

// ------------------------------------------------------------------ text

function paper(ticket: TicketEntry, paperColumns: S["PaperColumns"]): S["EnvironmentTicket"] {
  const order = v2().orders.get(ticket.orderNumber)!;
  return {
    id: ticket.id,
    orderNumber: order.number,
    environmentId: ticket.environmentId,
    paperColumns,
    title: `PEDIDO ${order.customerCheckNumber}`,
    text: ticketText(ticket, order, paperColumns),
  };
}

function ticketText(ticket: TicketEntry, order: StoredOrder, columns: number): string {
  const centred = (text: string) =>
    wrap(text, columns).map((line) => " ".repeat(Math.floor((columns - line.length) / 2)) + line);
  const rule = "-".repeat(columns);
  const lines = ticket.lineIndexes.flatMap((i) => {
    const line = order.orderItems![i];
    return wrap(`${line.quantity}x ${line.name ?? line.id}`, columns);
  });
  const others = ticket.otherEnvironments.join(", ").toUpperCase();
  return [
    ...centred(ticket.environmentName.toUpperCase()),
    ...centred(order.tableNumber ? `MESA ${order.tableNumber}` : "TOTEM"),
    rule,
    ...lines,
    rule,
    ...(others ? centred(`Este pedido também tem: ${others}`) : []),
  ].join("\n");
}
