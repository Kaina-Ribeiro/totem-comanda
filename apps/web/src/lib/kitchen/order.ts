import type { components } from "@/lib/core-api";

// The kitchen's order on contract v2 (pilot, COM-148): Go's SubmitOrderResponse.
// `number` is the key, `customerCheckNumber` the short number people call out,
// and the lines are `orderItems` (CheckItem) with options nested in `modifiers`.

export type KitchenOrder = components["schemas"]["SubmitOrderResponse"];
export type KitchenStatusChange = components["schemas"]["OrderStatusChange"];
type CheckItem = components["schemas"]["CheckItem"];

/** One line as the kitchen reads it: "2× Cappuccino", "Grande · Leite de aveia". */
export type KitchenLine = {
  /** Same for identical lines (same item, options and note). */
  key: string;
  /** Same for the same options at every depth, whatever the note. */
  variant: string;
  /** The product's id, for "Acabou" (an ITEM, SIZED_ITEM or COMBO_MEAL). */
  id: string;
  name: string;
  quantity: number;
  /**
   * The choices line (size, flavour, sauce), depth-first, "2× Queijo" when more than one.
   * On a line priced before contract 2.4.0 (`hasOptionKinds` false), every option, as before.
   */
  options: string[];
  /** The extras (`INGM`) for "Com:", "2× Bacon" when more than one; empty before 2.4.0. */
  extras: string[];
  /** The default ingredients taken out (`removed`, at any depth) for "Sem:"; empty before 2.4.0. */
  removed: string[];
  /** Each chosen option once, at any depth, for "Acabou" (ingredients kept included). */
  choices: { id: string; name: string }[];
  /** The note for this line ("Obs.:"). */
  note: string | null;
};

const shape = (item: CheckItem): string =>
  `${item.id}×${item.quantity}(${(item.modifiers ?? []).map(shape).join(",")})`;

/**
 * Whether a line was priced with contract 2.4.0, so it reads by the display rule
 * (design 2026-12-10-com-sem-modifiers, 3.3): some line at any depth has
 * `modifierType` or a non-empty `removed`. Older orders keep their stored body.
 */
export const hasOptionKinds = (item: CheckItem): boolean =>
  !!item.modifierType || (item.removed?.length ?? 0) > 0 || (item.modifiers ?? []).some(hasOptionKinds);

/** Choices to `options`, `INGM` to `extras`, kept `INGR` hidden; every `removed` to `removed`. */
function walk(modifiers: CheckItem[] | undefined, line: KitchenLine, kinds: boolean) {
  for (const m of modifiers ?? []) {
    const name = m.name ?? m.id;
    const label = m.quantity > 1 ? `${m.quantity}× ${name}` : name;
    if (!kinds) line.options.push(label);
    else if (m.modifierType === "INGM") line.extras.push(label);
    else if (m.modifierType !== "INGR") line.options.push(label);
    if (kinds) line.removed.push(...(m.removed ?? []).map((r) => r.name));
    if (!line.choices.some((c) => c.id === m.id)) line.choices.push({ id: m.id, name });
    walk(m.modifiers, line, kinds);
  }
}

/**
 * The order's lines for the screens. The kiosk sends one product line per
 * unit, so identical lines are merged and their quantities added up (a count
 * of units, never an amount of money).
 */
export function kitchenLines(order: KitchenOrder): KitchenLine[] {
  const lines: KitchenLine[] = [];
  for (const item of order.orderItems ?? []) {
    const note = item.specialNotes?.trim() || null;
    const variant = (item.modifiers ?? []).map(shape).join(",");
    const key = `${item.id}|${variant}|${note ?? ""}`;
    const same = lines.find((l) => l.key === key);
    if (same) {
      same.quantity += item.quantity;
      continue;
    }
    const line: KitchenLine = {
      key,
      variant,
      id: item.id,
      name: item.name ?? item.id,
      quantity: item.quantity,
      options: [],
      extras: [],
      removed: [],
      choices: [],
      note,
    };
    const kinds = hasOptionKinds(item);
    if (kinds) line.removed.push(...(item.removed ?? []).map((r) => r.name));
    walk(item.modifiers, line, kinds);
    lines.push(line);
  }
  return lines;
}

/** A line's options in one row, for the Produção tab: "Tradicional · Com: Milho · Sem: Tomate". */
export function lineSummary(line: Pick<KitchenLine, "options" | "extras" | "removed">): string {
  return [
    line.options.join(" · "),
    line.extras.length > 0 ? `Com: ${line.extras.join(", ")}` : "",
    line.removed.length > 0 ? `Sem: ${line.removed.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** When the order last changed status. */
export const updatedAt = (order: KitchenOrder): string => order.history.at(-1)?.at ?? order.placedAt;

/** When a ready order became ready; null while it is not ready. */
export const readyAt = (order: KitchenOrder): string | null =>
  order.status === "READY" ? (order.history.findLast((c) => c.status === "READY")?.at ?? null) : null;

/** Placed by the cashier at the counter: the order has neither a table nor a basket. */
export const isCounterOrder = (order: KitchenOrder): boolean => !order.tableNumber && !order.basketId;

/** "Mesa 7" for a table order, "Balcão" for a counter order; null for a kiosk order. */
export const originLabel = (order: KitchenOrder): string | null => {
  if (order.tableNumber) return `Mesa ${order.tableNumber}`;
  return isCounterOrder(order) ? "Balcão" : null;
};

/** "PARA LEVAR" for a take-out order (contract 2.3.0), so it gets packed; null otherwise. */
export const takeOutLabel = (order: KitchenOrder): string | null =>
  order.orderType === "TAKE_OUT" ? "PARA LEVAR" : null;

/** How the kitchen names an order: "Pedido 43", "Mesa 7, pedido 43" or "Balcão, pedido 43". */
export function orderLabel(order: KitchenOrder): string {
  const origin = originLabel(order);
  return origin
    ? `${origin}, pedido ${order.customerCheckNumber}`
    : `Pedido ${order.customerCheckNumber}`;
}
