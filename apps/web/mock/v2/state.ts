// In-memory catalogue, menus, baskets, payments, orders and tables of the mock.
// Devices, tokens, the clock and media are in ../state.ts, the store pace in
// ../pace.ts. It reseeds whenever ../state.ts switched scenario (which replaces
// its `state` object), so both always reset together.

import { state as base } from "../state.ts";
import type { Entity, S } from "./http.ts";
import { key } from "./http.ts";
import type { ReceiptEntry } from "./receipt.ts";
import {
  seedBadges,
  seedDiscountRules,
  seedEntities,
  seedEnvironments,
  seedMenus,
  seedStore,
  type MockMenuV2,
} from "./seed.ts";
import type { TicketEntry } from "./tickets.ts";

export type { MockMenuV2 };

export type Basket = {
  id: string;
  deviceId: string;
  /** The last request priced, so payments and orders can re-price it. */
  request: S["TotalsRequest"];
  couponCode: string | null;
  totals: S["TotalsResponse"];
};

export type Session = S["PaymentSession"] & {
  deviceId: string;
  /** The basket's order type when the session was created: the type that is charged (2.3.0). */
  orderType: S["OrderType"];
  /** Mock only: when the simulated Mercado Pago answers (ms since epoch). */
  outcomeAt: number;
  approvedAt: number | null;
};

export type StoredOrder = S["SubmitOrderResponse"] & {
  /** The kiosk that placed it; null for a table order (sent by a waiter). */
  deviceId: string | null;
  businessDate: string;
  couponCode: string | null;
};

export type Refund = {
  paymentId: string;
  basketId: string;
  amount: number;
  at: string;
  reason: "APPROVED_AFTER_EXPIRY" | "SECOND_PAYMENT";
};

function seed() {
  const entities = new Map<string, Entity>();
  for (const e of seedEntities()) entities.set(key(e.type, e.id), e);
  return {
    store: seedStore(),
    entities,
    menus: seedMenus(),
    badges: seedBadges(),
    environments: seedEnvironments(),
    discountRules: seedDiscountRules(),
    baskets: new Map<string, Basket>(),
    payments: new Map<string, Session>(),
    orders: new Map<string, StoredOrder>(),
    checkNumbers: { date: "", last: 0 },
    refunds: [] as Refund[],
    /** deviceId → Point terminal; kiosks not listed use MOCK-POINT-001. */
    terminals: new Map<string, string | null>(),
    /** Image entity id → width and height, for MediaAsset. */
    imageSizes: new Map<string, { width: number; height: number }>(),
    journeys: new Map<string, { deviceId: string; language: S["LanguageCode"]; at: string }>(),
    /** The store's table numbers, sorted as integers (waiter app support). */
    tables: Array.from({ length: 20 }, (_, i) => String(i + 1)),
    /** Mock only: a table has an open check from its first table order until the scenario resets. */
    openChecks: new Set<string>(),
    /** Guest papers for the board's print program, oldest first (receipt.ts). */
    receipts: [] as ReceiptEntry[],
    /** Order tickets per environment, oldest first (tickets.ts). */
    tickets: [] as TicketEntry[],
  };
}

export type V2State = ReturnType<typeof seed>;

let current: V2State | null = null;
let boundTo: object | null = null;

/** The state, reseeded when the base state was replaced (scenario switch). */
export function v2(): V2State {
  if (!current || boundTo !== base) {
    current = seed();
    boundTo = base;
  }
  return current;
}

export function paymentTerminalId(deviceId: string): string | null {
  const s = v2();
  if (s.terminals.has(deviceId)) return s.terminals.get(deviceId) ?? null;
  const device = base.devices.find((d) => d.id === deviceId);
  return device?.kind === "KIOSK" ? "MOCK-POINT-001" : null;
}
