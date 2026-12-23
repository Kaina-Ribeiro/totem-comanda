import type { components } from "@/lib/core-api";

import type { KioskMenu, MenuGroup, MenuOption, Product } from "./menu-graph";

// The kiosk basket and its v2 order lines (contract OrderItem, MODELS 8.2).
// The kiosk keeps one line per distinct choice with a quantity; Core gets one
// product line per unit (`quantity: 1`) with its options flat in `modifiers`,
// the tree given by `parentId` → `uniqueId`. Ids only: Go prices every line.

type Schemas = components["schemas"];
export type OrderItem = Schemas["OrderItem"];
export type CheckItem = Schemas["CheckItem"];
export type TotalsResponse = Schemas["TotalsResponse"];

/** One picked option: its group's key (path inside the product) and how many. */
export type Pick = { groupKey: string; optionId: string; quantity: number };

export type BasketLine = {
  guid: string;
  productId: string;
  quantity: number;
  /** Picks in display order, nested ones right after their option. */
  picks: Pick[];
};

export const basketUnits = (lines: BasketLine[]) => lines.reduce((n, line) => n + line.quantity, 0);

/** The most `OrderItem.specialNotes` holds (contract). */
const NOTE_MAX = 140;

/**
 * Tells the kitchen which default ingredients were taken out ("sem Tomate"): an
 * order lists only what stays, so the kitchen could not know. Always in the
 * kitchen's language (`kitchenName`), whatever the guest's. Over the limit it
 * stops at a whole name. Null when nothing was taken out.
 */
function kitchenNote(product: Product, line: BasketLine): string | null {
  const removed: string[] = [];
  const walk = (groups: MenuGroup[]) => {
    for (const group of groups) {
      for (const option of group.options) {
        const picked = line.picks.some((p) => p.groupKey === group.key && p.optionId === option.id && p.quantity > 0);
        if (group.modifierType === "INGR") {
          if (option.defaultQuantity > 0 && !picked) removed.push(`sem ${option.kitchenName}`);
        } else if (picked) {
          walk(option.groups);
        }
      }
    }
  };
  walk(product.groups);
  let note = removed.join(", ");
  while (note.length > NOTE_MAX && removed.length > 1) {
    removed.pop();
    note = `${removed.join(", ")}, …`;
  }
  return note ? note.slice(0, NOTE_MAX) : null;
}

/**
 * The v2 order lines for the basket: one product line per unit, `uniqueId` from 1.
 * `removedNote`: also write the "sem X" note, while the Core API does not send
 * `CheckItem.removed` (`option-kinds` in `CORE_UNSERVED`, contract 2.4.0).
 */
export function toOrderItems(menu: KioskMenu, lines: BasketLine[], removedNote: boolean): OrderItem[] {
  let next = 1;
  const items: OrderItem[] = [];
  for (const line of lines) {
    const product = menu.products[line.productId];
    const note = product && removedNote ? kitchenNote(product, line) : null;
    for (let unit = 0; unit < line.quantity; unit++) {
      const uniqueId = next++;
      const modifiers: OrderItem[] = [];
      const walk = (groups: MenuGroup[], parentId: number) => {
        for (const group of groups) {
          group.options.forEach((option, index) => {
            const pick = line.picks.find((p) => p.groupKey === group.key && p.optionId === option.id);
            if (!pick) return;
            const id = next++;
            modifiers.push({
              id: option.id,
              quantity: pick.quantity,
              uniqueId: id,
              parentId,
              position: index + 1,
              ...(group.modifierType ? { modifierType: group.modifierType } : {}),
            });
            walk(option.groups, id);
          });
        }
      };
      if (product) walk(product.groups, uniqueId);
      items.push({ id: line.productId, quantity: 1, uniqueId, modifiers, ...(note ? { specialNotes: note } : {}) });
    }
  }
  return items;
}

/**
 * Core's priced unit for each basket line. Core answers one CheckItem per
 * product line sent, in order, so a line of quantity 3 owns the next three; the
 * first stands for all (same choices, same price). Null if Core sent fewer.
 */
export function lineUnits(lines: BasketLine[], totals: TotalsResponse): Map<string, CheckItem | null> {
  const priced = totals.orderItems ?? [];
  const units = new Map<string, CheckItem | null>();
  let at = 0;
  for (const line of lines) {
    units.set(line.guid, priced[at] ?? null);
    at += line.quantity;
  }
  return units;
}

const KIND_OF: Partial<Record<NonNullable<MenuGroup["modifierType"]>, "size" | "extra" | "ingredient">> = {
  SIZE: "size",
  INGM: "extra",
  INGR: "ingredient",
};

const countedName = (name: string, quantity: number) => (quantity > 1 ? `${quantity}× ${name}` : name);

const pickOf = (line: BasketLine, group: MenuGroup, option: MenuOption) =>
  line.picks.find((p) => p.groupKey === group.key && p.optionId === option.id && p.quantity > 0);

/** The options of `groups` the line picked, in menu order (the order `toOrderItems` sends them). */
const pickedIn = (groups: MenuGroup[], line: BasketLine) =>
  groups.flatMap((group) =>
    group.options.flatMap((option) => {
      const pick = pickOf(line, group, option);
      return pick ? [{ group, option, quantity: pick.quantity }] : [];
    }),
  );

/** The names picked inside an option, at any depth; ingredients kept are not named. */
const namesInside = (groups: MenuGroup[], line: BasketLine): string[] =>
  pickedIn(groups, line).flatMap(({ group, option, quantity }) =>
    group.modifierType === "INGR" ? [] : [countedName(option.name, quantity), ...namesInside(option.groups, line)],
  );

/** Default ingredients taken out of `groups` and of what was picked in them, in menu order. */
const takenOut = (groups: MenuGroup[], line: BasketLine): string[] =>
  groups.flatMap((group) =>
    group.options.flatMap((option) => {
      if (pickOf(line, group, option)) return group.modifierType === "INGR" ? [] : takenOut(option.groups, line);
      return group.modifierType === "INGR" && option.defaultQuantity > 0 ? [option.name] : [];
    }),
  );

/**
 * The options picked in `groups`, each with the Core's line for it among `priced`,
 * the lines of that same level. Both are in the same order, so an option picked in
 * two groups takes one line each.
 */
function readOptions(groups: MenuGroup[], line: BasketLine, priced: CheckItem[] = []) {
  const unmatched = [...priced];
  return pickedIn(groups, line).map(({ group, option, quantity }) => {
    const at = unmatched.findIndex((m) => m.id === option.id);
    return {
      key: `${group.key}/${option.id}`,
      kind: (group.modifierType && KIND_OF[group.modifierType]) || ("choice" as const),
      name: countedName(option.name, quantity),
      inside: namesInside(option.groups, line),
      groups: option.groups,
      priced: at < 0 ? undefined : unmatched.splice(at, 1)[0],
    };
  });
}

type ReadOption = ReturnType<typeof readOptions>[number];

/** One amount of a line's bill, for one unit of the product: null while the Core has not priced it. */
export type BillRow = { key: string; label: string; amount: number | null };

const billRow = ({ key, name, inside, priced }: ReadOption): BillRow => ({
  key,
  label: inside.length > 0 ? `${name} (${inside.join(", ")})` : name,
  amount: priced?.total ?? null,
});

/** What "Seu pedido" writes under a line. */
export type LineSummary = {
  /** Sizes and choices with no row of their own, for the line under the name. */
  choices: string[];
  /** Default ingredients taken out, for "Sem:". */
  removed: string[];
  /** `INGM` options, for "Com:". */
  extras: BillRow[];
  /** Base plus rows that add up to the total; null when the line shows one price, as a whole.
   * `base.label` is the size name on a sized item; null when the product's own header row holds the base. */
  bill: { base: { label: string | null; amount: number | null }; charged: BillRow[]; total: number | null } | null;
};

/**
 * The summary and bill of a basket line (design 2026-12-11-kiosk-adjustments 5.4).
 * Every amount is copied from the Core's priced `unit`, never computed. The base
 * is the product's own `price` (shown on the line's header row, `label: null`); a
 * sized item's is its size's `price` (shown as a row under the name, because its
 * `total` also holds the options under it, which count as the product's). Each row
 * is an option line's `total`, with what is nested under it. A line has a bill
 * when `billable` and something besides the base has an amount to show.
 */
export function lineSummary(product: Product, line: BasketLine, unit: CheckItem | null, billable: boolean): LineSummary {
  const picked = readOptions(product.groups, line, unit?.modifiers);
  const size = product.type === "SIZED_ITEM" ? picked.find((o) => o.kind === "size") : undefined;
  const underSize = size ? readOptions(size.groups, line, size.priced?.modifiers) : [];
  const options = [...underSize, ...picked.filter((o) => o !== size)];

  const extras = options.filter((o) => o.kind === "extra").map(billRow);
  const charged = options.filter((o) => o.kind !== "extra" && (o.priced?.total ?? 0) > 0);
  const hasBill = billable && (extras.length > 0 || charged.length > 0);

  const named = options.filter((o) => (o.kind === "size" || o.kind === "choice") && !(hasBill && charged.includes(o)));
  const choices = named.flatMap((o) => [o.name, ...o.inside]);
  const removed = takenOut(product.groups, line);
  if (!hasBill) return { choices: size ? [size.name, ...choices] : choices, removed, extras, bill: null };

  const base = size
    ? { label: size.name, amount: size.priced?.price ?? null }
    : { label: null, amount: unit?.price ?? null };
  return { choices, removed, extras, bill: { base, charged: charged.map(billRow), total: unit?.total ?? null } };
}
