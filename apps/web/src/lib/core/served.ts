/**
 * Parts of the contract the Core API in this environment does not serve yet (COM-177).
 * `CORE_UNSERVED` names them, separated by commas or spaces; the app then hides their
 * controls instead of showing buttons that fail. Nothing is deleted: with the variable
 * unset (the mock serves all 74 operations) every screen is as before, and taking a
 * name out of the list brings its controls back.
 *
 * Read it on the server, per request (after a dynamic call such as `asOwner` or
 * `connection()`), never in a prerendered shell: the build has no such variable.
 */
export const FEATURES = [
  /** `PUT /v2/admin/pace`, `PUT /v2/admin/pace/wait-minutes`, `PUT /v2/kitchen/pace`. */
  "pace",
  /** `POST` and `DELETE /v2/admin/menus/{menuId}/force`. */
  "force-menu",
  /** `POST /v2/kitchen/close-day`. */
  "close-day",
  /** `POST /v2/admin/orders/{number}/cancel`. */
  "cancel-order",
  /** `GET` and `PUT /v2/admin/tables`: the back office's "Mesas" page (COM-181). */
  "tables",
  /** The store's `attract` (contract 2.2.0): Loja's "Tela de abertura" card (COM-198). */
  "attract",
  /**
   * Take-out orders (contract 2.3.0): `orderType=TAKE_OUT` on the menu, totals and orders,
   * `takeOutPriceOverride` and the report's take-out fields. While listed every kiosk order is
   * dine-in, and the back office hides the take-out prices and the report's take-out line.
   */
  "take-out",
  /**
   * Option kinds on priced lines (contract 2.4.0): `CheckItem.modifierType` and
   * `CheckItem.removed`. While listed the kiosk keeps writing "sem X" in `specialNotes`,
   * since the kitchen learns the removals only from it. The kitchen itself has no gate.
   */
  "option-kinds",
  /**
   * `GET /v2/kitchen/stream`, the kitchen's live events. While listed the kitchen does not
   * open the stream (each try was a 502 from the BFF) and polls every 2 s by design, with a
   * calm "Atualiza a cada 2 s" instead of "Reconectando…" (COM-211).
   */
  "stream",
  /**
   * Environments and order tickets (contract 2.6.0): `/v2/admin/environments` and an item's
   * `environmentIds`. While listed the back office has no "Ambientes" page and no item card.
   */
  "environments",
] as const;

export type Feature = (typeof FEATURES)[number];

type Env = Readonly<Record<string, string | undefined>>;

const isFeature = (name: string): name is Feature => (FEATURES as readonly string[]).includes(name);

/** The features `CORE_UNSERVED` names, in the order written. Unknown names are ignored. */
export function unservedFeatures(env: Env = process.env): Feature[] {
  return (env.CORE_UNSERVED ?? "").split(/[\s,]+/).filter(isFeature);
}

/** False when this environment's Core API does not serve `feature`. */
export function isServed(feature: Feature, env: Env = process.env): boolean {
  return !unservedFeatures(env).includes(feature);
}
