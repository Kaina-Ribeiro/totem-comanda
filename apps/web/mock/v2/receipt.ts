// The guest paper of a kiosk order (contract getNextReceipt, confirmReceiptPrinted). The mock
// queues one entry per new kiosk order, for the device that placed it, and builds the paper
// only when the board's print program asks for it, so a paper that cannot be built never
// fails an order. The mock knows nothing about printers: with no print program running, an
// entry just ages out after 10 minutes.
//
// The layout is the Core API design's (2026-12-24, section 6.3): rows finished at 32 columns,
// every amount copied from the priced order. The only sum is the total of a folded block.

import { ok, type Reply } from "../http.ts";
import { now } from "../state.ts";
import { notFound, toBrl, toCents, type S } from "./http.ts";
import { v2 } from "./state.ts";

const WIDTH = 32;
const INDENT = 3;
const MAX_AGE_MS = 10 * 60_000;
const RULE = "-".repeat(WIDTH);

type Line = S["CheckItem"];
type Row = S["ReceiptRow"];
type Span = S["ReceiptSpan"];

export type ReceiptOrder = Pick<
  S["SubmitOrderResponse"],
  "number" | "customerCheckNumber" | "orderType" | "placedAt" | "orderItems" | "discounts" | "total"
>;

// ------------------------------------------------------------------ queue

/** A paper waiting for the board's print program. `createdAt` is the order's `placedAt` in ms. */
export type ReceiptEntry = {
  orderNumber: string;
  deviceId: string;
  method: S["PaymentSession"]["method"];
  createdAt: number;
  printedAt: number | null;
};

export function queueReceipt(order: S["SubmitOrderResponse"], deviceId: string, method: ReceiptEntry["method"]): void {
  v2().receipts.push({ orderNumber: order.number, deviceId, method, createdAt: Date.parse(order.placedAt), printedAt: null });
}

/** The oldest unconfirmed paper of `deviceId` younger than 10 minutes; the same until it is confirmed. */
export function nextReceipt(deviceId: string, at: Date = now()): Reply {
  for (const entry of v2().receipts) {
    if (entry.deviceId !== deviceId || entry.printedAt !== null || at.getTime() - entry.createdAt >= MAX_AGE_MS) continue;
    try {
      const order = v2().orders.get(entry.orderNumber)!;
      return ok(buildReceiptPaper(order, entry.method, v2().store.locationName, v2().store.timezone));
    } catch (error) {
      console.error(`[mock] receipt of order ${entry.orderNumber} skipped, it could not be built: ${error}`);
      entry.printedAt = at.getTime();
    }
  }
  return { status: 204 };
}

/** Takes the paper out of the queue. Idempotent; another device's paper is not found. */
export function confirmReceipt(orderNumber: string, deviceId: string): Reply {
  const entry = v2().receipts.find((e) => e.orderNumber === orderNumber && e.deviceId === deviceId);
  if (!entry) return notFound();
  entry.printedAt ??= now().getTime();
  return { status: 204 };
}

// ------------------------------------------------------------------ rows

const span = (text: string, bold = false): Span => ({ text, bold });
const row = (spans: Span[], align: Row["align"] = "LEFT", large = false): Row => ({ align, large, spans });
const plain = (text: string, bold = false): Row => row(text === "" ? [] : [span(text, bold)]);
const centered = (text: string, bold = false, large = false): Row => row(text === "" ? [] : [span(text, bold)], "CENTER", large);

const formatMoney = (amount: number) =>
  `R$ ${amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Words wrapped into pieces of at most `room` characters; a longer word is cut. */
function wrap(text: string, room: number): string[] {
  const parts = text.trim().split(/\s+/).flatMap((word) => word.match(new RegExp(`.{1,${room}}`, "gs")) ?? []);
  const pieces: string[] = [];
  let current = "";
  for (const part of parts) {
    if (current === "") current = part;
    else if (current.length + 1 + part.length <= room) current += ` ${part}`;
    else {
      pieces.push(current);
      current = part;
    }
  }
  pieces.push(current);
  return pieces;
}

const textRows = (indent: number, text: string) => wrap(text, WIDTH - indent).map((piece) => " ".repeat(indent) + piece);

/** The amount sits at column 32 of the last piece when it fits with one space, else on a row of its own. */
function amountRows(indent: number, text: string, amount: number, sign = ""): string[] {
  const pieces = textRows(indent, text);
  const money = sign + formatMoney(amount);
  const free = WIDTH - pieces[pieces.length - 1].length - money.length;
  if (free >= 1) pieces[pieces.length - 1] += " ".repeat(free) + money;
  else pieces.push(" ".repeat(WIDTH - money.length) + money);
  return pieces;
}

/** "Sem:" or "Com:" in bold, then `text` (wrapped at the same indent). */
function labelRows(label: string, text = ""): Row[] {
  const [first, ...rest] = wrap(text === "" ? label : `${label} ${text}`, WIDTH - INDENT);
  const spans = [span(" ".repeat(INDENT)), span(label, true), span(first.slice(label.length))].filter((s) => s.text !== "");
  return [row(spans), ...rest.map((piece) => plain(" ".repeat(INDENT) + piece))];
}

// ------------------------------------------------------------------ one product line

const options = (line: Line) => line.modifiers ?? [];
const isExtra = (o: Line) => o.modifierType === "INGM";
const isShown = (o: Line) => o.modifierType !== "INGM" && o.modifierType !== "INGR";
const charges = (o: Line) => (o.total ?? 0) > 0;
const nameOf = (o: Line) => o.name ?? o.id;
const counted = (o: Line) => (o.quantity > 1 ? `${o.quantity}x ${nameOf(o)}` : nameOf(o));
const below = (o: Line): Line[] => options(o).flatMap((inner) => [inner, ...below(inner)]);
const hasKinds = (line: Line): boolean =>
  line.modifierType != null || (line.removed ?? []).length > 0 || options(line).some(hasKinds);
const removedBy = (line: Line): string[] => [
  ...(line.removed ?? []).map((r) => r.name),
  ...options(line).flatMap(removedBy),
];

/** What the guest chose and what was added, as the kiosk's "Seu pedido" reads a line (rules 2 to 6). */
function read(line: Line) {
  const size = options(line).find((o) => o.modifierType === "SIZE");
  // The options under a size count as options of the line.
  const direct = [...(size ? options(size) : []), ...options(line).filter((o) => o !== size)];
  const extras = direct.filter(isExtra);
  const charged = direct.filter((o) => !isExtra(o) && charges(o));
  const nested = direct.flatMap((o) => below(o).filter(isExtra));
  const inside = (o: Line) => below(o).filter(isShown).map(counted);
  const named = (o: Line) => [counted(o), ...inside(o)];
  const label = (o: Line) => (inside(o).length > 0 ? `${counted(o)} (${inside(o).join(", ")})` : counted(o));
  const billed = line.quantity === 1 && line.price != null && (extras.length > 0 || charged.length > 0);
  return { size, direct, extras, charged, nested, inside, named, label, billed };
}

const heading = (line: Line, count: number) => `${count > 1 ? count : line.quantity}x ${nameOf(line)}`;

function structuredBlock(line: Line, count: number): Row[] {
  const { size, direct, extras, charged, nested, named, label, billed } = read(line);
  const rows: Row[] = [];
  const add = (strings: string[], bold = false) => rows.push(...strings.map((s) => plain(s, bold)));

  if (billed && !size) add(amountRows(0, heading(line, count), line.price!));
  else if (count > 1 || billed) add(textRows(0, heading(line, count)));
  else add(amountRows(0, heading(line, count), line.total ?? 0));

  const choices = direct.filter((o) => isShown(o) && !(billed && charged.includes(o))).flatMap(named);
  const listed = billed || !size ? choices : [nameOf(size), ...choices];
  if (listed.length > 0) add(textRows(INDENT, listed.join(", ")));
  const removed = removedBy(line);
  if (removed.length > 0) rows.push(...labelRows("Sem:", removed.join(", ")));

  if (billed) {
    if (size) add(amountRows(INDENT, nameOf(size), size.price ?? 0));
    for (const o of charged) add(amountRows(INDENT, `+ ${label(o)}`, o.total ?? 0));
    if (extras.length + nested.length > 0) rows.push(...labelRows("Com:"));
    for (const o of extras) add(amountRows(INDENT, `+ ${label(o)}`, o.total ?? 0));
    for (const o of nested) add(textRows(INDENT, `+ ${counted(o)}`));
    add(amountRows(INDENT, count > 1 ? "Total de cada" : "Total do item", line.total ?? 0), true);
  } else if (extras.length + nested.length > 0) {
    rows.push(...labelRows("Com:"));
    for (const o of [...extras, ...nested]) add(textRows(INDENT, `+ ${counted(o)}`));
  }
  return rows;
}

/** A line priced before option kinds keeps its option rows and notes (rule 9). */
function legacyBlock(line: Line, count: number): Row[] {
  const strings = count > 1 ? textRows(0, heading(line, count)) : amountRows(0, heading(line, count), line.total ?? 0);
  const optionRows = (o: Line, indent: number): string[] => [
    ...(charges(o) ? amountRows(indent, `+ ${counted(o)}`, o.total ?? 0) : textRows(indent, counted(o))),
    ...options(o).flatMap((inner) => optionRows(inner, indent + INDENT)),
  ];
  strings.push(...options(line).flatMap((o) => optionRows(o, INDENT)));
  const note = line.specialNotes?.trim();
  if (note) strings.push(...textRows(INDENT, note));
  return strings.map((s) => plain(s));
}

/** Identical units share a block: the signature leaves out ids (rule 10). */
const signature = (line: Line): string =>
  JSON.stringify([
    nameOf(line),
    line.quantity,
    line.price,
    line.total,
    line.modifierType,
    line.specialNotes ?? null,
    (line.removed ?? []).map((r) => r.name),
    options(line).map(signature),
  ]);

/** Lines of quantity 1 that are equal in everything printed and priced, in the position of the first. */
function fold(lines: Line[]): Line[][] {
  const blocks = new Map<string, Line[]>();
  lines.forEach((line, i) => {
    const id = line.quantity === 1 ? signature(line) : `line ${i}`;
    blocks.set(id, [...(blocks.get(id) ?? []), line]);
  });
  return [...blocks.values()];
}

function itemBlock(units: Line[]): Row[] {
  const [line] = units;
  const count = units.length;
  const rows = hasKinds(line) ? structuredBlock(line, count) : legacyBlock(line, count);
  if (count > 1) {
    const sum = toBrl(units.reduce((cents, unit) => cents + toCents(unit.total), 0));
    rows.push(...amountRows(INDENT, `${count} x ${formatMoney(line.total ?? 0)}`, sum).map((s) => plain(s, true)));
  }
  return rows;
}

// ------------------------------------------------------------------ the paper

function placedAt(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const at = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${at("day")}/${at("month")}/${at("year")} ${at("hour")}:${at("minute")}`;
}

/** The guest paper as rows for a 32-column printer (contract `ReceiptPaper`). */
export function buildReceiptPaper(
  order: ReceiptOrder,
  method: ReceiptEntry["method"],
  storeName: string,
  timeZone: string,
): S["ReceiptPaper"] {
  const rows: Row[] = [
    ...wrap(storeName, WIDTH).map((piece) => centered(piece, true)),
    centered(placedAt(order.placedAt, timeZone)),
    centered(""),
    centered("PEDIDO", false, true),
    centered(order.customerCheckNumber, false, true),
    ...(order.orderType === "TAKE_OUT" ? [centered("PARA LEVAR", true, true)] : []),
    plain(RULE),
  ];
  fold(order.orderItems ?? []).forEach((units, i) => {
    if (i > 0) rows.push(plain(""));
    rows.push(...itemBlock(units));
  });
  rows.push(plain(RULE));
  for (const discount of order.discounts ?? []) {
    rows.push(...amountRows(0, `Desconto (${discount.id})`, discount.value ?? 0, "-").map((s) => plain(s)));
  }
  rows.push(...amountRows(0, "TOTAL", order.total).map((s) => plain(s, true)));
  rows.push(plain(method === "CARD" ? "Pago com cartão" : "Pago com Pix"), plain(RULE), centered("Não é documento fiscal"));
  return { orderNumber: order.number, rows };
}
