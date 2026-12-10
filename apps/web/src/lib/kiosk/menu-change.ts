import type { BasketLine } from "./basket";
import { type Draft, draftToLine, lineToDraft, missingChoice } from "./builder";
import type { KioskMenu, MenuGroup, MenuOption, Product } from "./menu-graph";

// The menu changed while a guest was ordering (design
// docs/specs/2026-12-10-kiosk-menu-change-mid-order-design.md, 5.4): each basket
// line is fitted to the new menu, keeping what the guest chose, and the lines
// that came out different are named so "Seu pedido" can tell the guest. Only
// the same option id is the same option, never a name or a position. Prices are
// compared, never added up: every amount shown still comes from the Core.

/** How a line came out: as it was, different, short of a required choice, or off the menu. */
export type LineFit = "same" | "changed" | "needsChoice" | "gone";

type OldPick = { group: MenuGroup; option: MenuOption; quantity: number };

const noLimit = (max: number) => max || Infinity;
const isIngredients = (group: MenuGroup) => group.modifierType === "INGR";
const offers = (group: MenuGroup, id: string) => group.options.some((o) => o.id === id && o.available);

/** The line's picks in `groups` (one level of the old product), in the line's order. */
function picksIn(line: BasketLine, groups: MenuGroup[]): OldPick[] {
  return line.picks.flatMap((pick) => {
    const group = groups.find((g) => g.key === pick.groupKey);
    const option = group?.options.find((o) => o.id === pick.optionId);
    return group && option && pick.quantity > 0 ? [{ group, option, quantity: pick.quantity }] : [];
  });
}

/** What the guest took out: the default ingredients (INGR) the line does not pick, by id. */
function takenOut(product: Product, line: BasketLine): Set<string> {
  const ids = new Set<string>();
  const walk = (groups: MenuGroup[]) => {
    for (const group of groups) {
      for (const option of group.options) {
        const picked = line.picks.some((p) => p.groupKey === group.key && p.optionId === option.id && p.quantity > 0);
        if (isIngredients(group) && option.defaultQuantity > 0 && !picked) ids.add(option.id);
        if (picked) walk(option.groups);
      }
    }
  };
  walk(product.groups);
  return ids;
}

/**
 * Where a pick of the old level goes in the new one: its group, when that is still
 * there; else the one group of the level that offers its option (none or two: dropped).
 */
function targetOf(pick: OldPick, after: MenuGroup[]): MenuGroup | undefined {
  const same = after.find((g) => g.id === pick.group.id);
  if (same) return !isIngredients(same) && offers(same, pick.option.id) ? same : undefined;
  const offering = after.filter((g) => !isIngredients(g) && offers(g, pick.option.id));
  return offering.length === 1 ? offering[0] : undefined;
}

/**
 * Fits one level: `after` the new groups, `before` the old groups at the same
 * place (none when the level is new). Fills `picks` by new group key.
 */
function fitLevel(after: MenuGroup[], before: MenuGroup[], line: BasketLine, removed: Set<string>, picks: Draft["picks"]) {
  const old = picksIn(line, before);
  const moved = new Map<string, OldPick[]>();
  for (const pick of old) {
    const target = isIngredients(pick.group) ? undefined : targetOf(pick, after);
    if (target) moved.set(target.key, [...(moved.get(target.key) ?? []), pick]);
  }
  for (const group of after) {
    const chosen: Record<string, number> = {};
    if (isIngredients(group)) {
      // The new defaults, but what the guest took out stays out and what they kept keeps its quantity.
      for (const option of group.options) {
        if (!option.available) continue;
        const kept = old.find((p) => isIngredients(p.group) && p.option.id === option.id);
        const quantity = kept ? kept.quantity : removed.has(option.id) ? 0 : option.defaultQuantity;
        if (quantity > 0) chosen[option.id] = Math.min(quantity, noLimit(option.maxChoices));
      }
    } else if (moved.has(group.key)) {
      // The guest's picks, cut to the option's and the group's max in the line's order.
      let room = noLimit(group.max);
      for (const pick of moved.get(group.key)!) {
        const option = group.options.find((o) => o.id === pick.option.id)!;
        const quantity = Math.min(pick.quantity, noLimit(option.maxChoices) - (chosen[option.id] ?? 0), room);
        if (quantity <= 0) continue;
        chosen[option.id] = (chosen[option.id] ?? 0) + quantity;
        room -= quantity;
      }
    } else if (!before.some((g) => g.id === group.id)) {
      // A group new to this level gets its defaults, as a new line would.
      for (const option of group.options) {
        if (option.available && option.defaultQuantity > 0) {
          chosen[option.id] = Math.min(option.defaultQuantity, noLimit(option.maxChoices));
        }
      }
    }
    picks[group.key] = chosen;
    for (const option of group.options) {
      if (!chosen[option.id]) continue;
      const source = old.find((p) => p.option.id === option.id && isIngredients(p.group) === isIngredients(group));
      fitLevel(option.groups, source?.option.groups ?? [], line, removed, picks);
    }
  }
}

/** What the guest gets and the menu prices of it: option ids with quantities, and the prices when `prices`. */
function signature(product: Product, line: BasketLine, prices: boolean): string {
  const priceOf = new Map<string, number>();
  const walk = (groups: MenuGroup[]) => {
    for (const group of groups) {
      for (const option of group.options) {
        priceOf.set(`${group.key} ${option.id}`, option.price);
        walk(option.groups);
      }
    }
  };
  if (prices) walk(product.groups);
  const parts = line.picks.map(
    (p) => `${p.optionId}×${p.quantity}${prices ? `@${priceOf.get(`${p.groupKey} ${p.optionId}`) ?? "?"}` : ""}`,
  );
  return [...parts.sort(), prices ? `@${product.price}` : ""].join("|");
}

/**
 * Fits a basket line to the new menu's product (`after`), given the product it
 * was built on (`before`). `prices: false` on an order-type switch, where every
 * price is expected to move. A product off the menu is `gone`, and a product
 * switched off is left as it is: in both the guest gets today's messages.
 */
export function fitLine(
  line: BasketLine,
  before: Product | undefined,
  after: Product | undefined,
  prices = true,
): { line: BasketLine; fit: LineFit } {
  if (!after) return { line, fit: "gone" };
  if (!after.available) return { line, fit: "same" };
  // Off an older menu and back on this one: its own picks are the best guide.
  const old = before ?? after;
  const draft: Draft = { quantity: line.quantity, picks: {} };
  fitLevel(after.groups, old.groups, line, takenOut(old, line), draft.picks);
  const fitted = draftToLine(after, draft, line.guid);
  if (missingChoice(after, draft) && !missingChoice(old, lineToDraft(old, line))) return { line: fitted, fit: "needsChoice" };
  if (signature(old, line, prices) !== signature(after, fitted, prices)) return { line: fitted, fit: "changed" };
  // Same for the guest, but a pick may have moved to another group's key.
  return { line: JSON.stringify(fitted) === JSON.stringify(line) ? line : fitted, fit: "same" };
}

/** Fits every line; `altered` names the lines the guest should check ("Mudou", "Escolha"). */
export function fitBasket(
  before: KioskMenu,
  after: KioskMenu,
  lines: BasketLine[],
  prices = true,
): { lines: BasketLine[]; altered: string[] } {
  const altered: string[] = [];
  const fitted = lines.map((line) => {
    const result = fitLine(line, before.products[line.productId], after.products[line.productId], prices);
    if (result.fit === "changed" || result.fit === "needsChoice") altered.push(line.guid);
    return result.line;
  });
  return { lines: fitted, altered };
}

/** The required choice a basket line lacks on `menu` (a group the menu added since), or null. */
export function lineMissingChoice(menu: KioskMenu, line: BasketLine): MenuGroup | null {
  const product = menu.products[line.productId];
  return product ? missingChoice(product, lineToDraft(product, line)) : null;
}
