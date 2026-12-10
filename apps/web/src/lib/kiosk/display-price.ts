import { canAdd, type Draft, groupCount, quantityOf } from "./builder";
import type { MenuGroup, Product } from "./menu-graph";

// Display only (SPEC 4.2): the kiosk may add the menu's option prices to show the
// price of the item being built. Every amount charged (basket lines, discount,
// total) still comes from the Core API (POST /v2/totals).

/** BRL → integer cents, so sums carry no float error (0.1 + 0.2). */
const cents = (brl: number) => Math.round(brl * 100);

/**
 * One unit of `groups` as the Core's BasketPricer prices it: every pick costs its
 * option's price plus its own nested picks, times its quantity; defaults count like
 * any pick. A required group not filled yet adds its cheapest available options up
 * to `min`, so the price starts at the lowest the guest can get and only goes up.
 */
function groupsCents(groups: MenuGroup[], draft: Draft): number {
  let total = 0;
  for (const group of groups) {
    for (const option of group.options) {
      const quantity = quantityOf(draft, group, option);
      if (quantity > 0) total += quantity * (cents(option.price) + groupsCents(option.groups, draft));
    }
    const missing = group.min - groupCount(draft, group);
    if (missing > 0) {
      const cheapest = group.options
        .filter((option) => option.available && quantityOf(draft, group, option) === 0)
        .map((option) => cents(option.price))
        .sort((a, b) => a - b)
        .slice(0, missing);
      total += cheapest.reduce((sum, price) => sum + price, 0);
    }
  }
  return total;
}

/**
 * Whether every top-level required choice (the size included) costs the same, so
 * the price cannot vary with it: then "A partir de" says nothing true. Unavailable
 * options count, as they do in the Core's `displayPrice`.
 */
export function priceIsFixed(product: Product): boolean {
  return product.groups
    .filter((group) => group.min >= 1)
    .every((group) => new Set(group.options.map((option) => cents(option.price))).size <= 1);
}

/**
 * The price of the item being built, times its quantity, for the item screen's
 * button. `from` is true while a required choice is missing and could change it.
 * A sized item's own price counts as zero: its sizes carry the price, as in the Core.
 */
export function draftPrice(product: Product, draft: Draft): { amount: number; from: boolean } {
  const own = product.type === "SIZED_ITEM" ? 0 : cents(product.price);
  const unit = own + groupsCents(product.groups, draft);
  return {
    amount: (unit * draft.quantity) / 100,
    from: !canAdd(product, draft) && !priceIsFixed(product),
  };
}
