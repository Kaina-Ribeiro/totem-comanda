import type { SubmitOrderResponse, TotalsResponse } from "@/app/kiosk/actions";
import { type BasketLine, type CheckItem, lineUnits } from "@/lib/kiosk/basket";
import type { Result } from "@/lib/kiosk/core";
import { fitBasket, lineMissingChoice } from "@/lib/kiosk/menu-change";
import { findProduct, type KioskMenu, type KioskOrderType } from "@/lib/kiosk/menu-graph";
import type { Language, Strings } from "@/lib/kiosk/strings";

import { resolveTrail } from "./section-trail";

/** One journey on the kiosk, held in the browser from tap to reset. */
export type Journey = {
  phase:
    | "attract"
    | "orderType"
    | "starting"
    | "startFailed"
    | "menu"
    | "item"
    | "basket"
    | "checkout"
    | "success";
  language: Language;
  /**
   * Eat in or take away (COM-204): picked on the choice screen, switched by the
   * pill on the menu and basket screens, fixed once checkout opens. The menu,
   * totals, coupon and order are all for this type.
   */
  orderType: KioskOrderType;
  orderNonce: string | null;
  journeyStartedTimestamp: string | null;
  /** The menu loaded at journey start, in `language`, read into a tree. */
  menu: KioskMenu | null;
  /** The Core's ETag of `menu`: "Seu pedido" asks the Core whether it is still the active one. */
  menuEtag: string | null;
  strings: Strings | null;
  /** What the kiosk sends: product and option ids with quantities, never prices. */
  basket: BasketLine[];
  /**
   * Lines a menu change altered ("Mudou", or "Escolha" while a choice is missing),
   * by guid, until the guest saves or removes them.
   */
  altered: string[];
  /**
   * The menu check of "Seu pedido" (design 2026-12-10-kiosk-menu-change-mid-order, 5.2):
   * set while it runs, on every opening of the screen and once after a basket the
   * Core refused (VALIDATION_FAILED). A tap on pay meanwhile waits here (`payKey`).
   */
  menuCheck: { payKey: string | null } | null;
  /** The basket (`totalsKey`) a VALIDATION_FAILED already checked the menu for: once, never a loop. */
  recheckedKey: string | null;
  /**
   * The section open on the menu screen, as ids from the top category down to
   * the subcategory on screen (`resolveTrail`); empty is the first category.
   * Kept while an item is open and across a menu reload.
   */
  sectionPath: string[];
  /**
   * The product open in the builder, and the basket line it edits, if any.
   * `fromOffer`: picked on the cross-sell sheet, so saving it offers nothing
   * (one round of cross-sell per add).
   */
  item: { productId: string; editGuid: string | null; returnTo: "menu" | "basket"; fromOffer: boolean } | null;
  /** The coupon code on the basket (one per order). */
  coupon: string | null;
  /** Go's basket for this journey, from the first `POST /v2/totals`. */
  basketId: string | null;
  /** Go's latest totals, for the basket they were asked for (`key`, and its lines in `basket`). */
  totals: { key: string; basket: BasketLine[]; result: Result<TotalsResponse> } | null;
  /** The `Idempotency-Key` that places this basket; kept while the basket stays the same. */
  checkout: { key: string; orderKey: string } | null;
  /** What to offer after an add: the product's swap sell, then its cross-sells. */
  offer: { kind: "swap"; guid: string; productId: string } | { kind: "crossSell"; productId: string } | null;
  /** The placed order: its number comes from Go. */
  placed: SubmitOrderResponse | null;
};

export type JourneyAction =
  | { type: "language"; language: Language }
  /**
   * The tap on the attract screen (or "Começar de novo"). With `askOrderType`
   * (take-out served) the tap opens the choice screen; else it starts dine-in.
   */
  | { type: "start"; askOrderType?: boolean }
  /** The choice screen: the journey starts for this type. */
  | { type: "pickOrderType"; orderType: KioskOrderType }
  | {
      type: "started";
      orderNonce: string;
      journeyStartedTimestamp: string | null;
      menu: KioskMenu;
      menuEtag: string | null;
      strings: Strings;
    }
  | { type: "startFailed" }
  | { type: "relocalized"; language: Language; menu: KioskMenu; menuEtag: string | null; strings: Strings }
  /** The pill: the menu reloaded for the other type. Only on the menu and basket screens. */
  | { type: "switchOrderType"; orderType: KioskOrderType; menu: KioskMenu; menuEtag: string | null; strings: Strings }
  /** The menu check came back: the new menu when it changed; null when it did not, or failed. */
  | { type: "menuChecked"; refreshed: { menu: KioskMenu; menuEtag: string | null } | null }
  | { type: "addLine"; line: BasketLine }
  /** A category on the rail: its top level. */
  | { type: "pickSection"; sectionId: string }
  /** A subcategory tile: one level down. */
  | { type: "openSubsection"; sectionId: string }
  /** "Voltar": one level up; nothing at the top. */
  | { type: "sectionBack" }
  | { type: "openItem"; productId: string; editGuid?: string; fromOffer?: boolean }
  | { type: "closeItem" }
  | { type: "saveItem"; line: BasketLine }
  /** The guest took the swap: the line now holds the target product. */
  | { type: "swapped"; line: BasketLine }
  /** The swap offer was declined (or taken): go on to cross-sells. */
  | { type: "swapDone" }
  | { type: "crossSellAccepted"; lines: BasketLine[] }
  | { type: "crossSellDismissed" }
  | { type: "openBasket" }
  | { type: "openMenu" }
  | { type: "lineQuantity"; guid: string; quantity: number }
  | { type: "removeLine"; guid: string }
  | { type: "priced"; key: string; result: Result<TotalsResponse> }
  /** Go no longer knows `basketId` (NOT_FOUND): price a new basket, without the coupon. */
  | { type: "basketLost" }
  | { type: "coupon"; code: string | null }
  | { type: "openCheckout"; orderKey: string }
  | { type: "placed"; placed: SubmitOrderResponse }
  | { type: "reset"; language: Language };

export function initialJourney(language: Language): Journey {
  return {
    phase: "attract",
    language,
    orderType: "DINEIN",
    orderNonce: null,
    journeyStartedTimestamp: null,
    menu: null,
    menuEtag: null,
    strings: null,
    basket: [],
    altered: [],
    menuCheck: null,
    recheckedKey: null,
    sectionPath: [],
    item: null,
    coupon: null,
    basketId: null,
    totals: null,
    checkout: null,
    offer: null,
    placed: null,
  };
}

/**
 * Every opening of "Seu pedido" (from the menu, an item or checkout) starts a
 * menu check, and leaving it drops the check: an answer that comes back after
 * the guest left is ignored, and the next opening asks again.
 */
export function journeyReducer(state: Journey, action: JourneyAction): Journey {
  const next = reduce(state, action);
  if (next.phase !== "basket") return next.menuCheck ? { ...next, menuCheck: null } : next;
  return state.phase === "basket" ? next : { ...next, menuCheck: { payKey: null } };
}

function reduce(state: Journey, action: JourneyAction): Journey {
  switch (action.type) {
    case "language":
      return { ...state, language: action.language };
    case "start":
      if (state.phase === "attract" && action.askOrderType) return { ...state, phase: "orderType" };
      return state.phase === "attract" || state.phase === "startFailed" ? { ...state, phase: "starting" } : state;
    case "pickOrderType":
      return state.phase === "orderType" ? { ...state, phase: "starting", orderType: action.orderType } : state;
    case "started":
      if (state.phase !== "starting") return state;
      return {
        ...state,
        phase: "menu",
        orderNonce: action.orderNonce,
        journeyStartedTimestamp: action.journeyStartedTimestamp,
        menu: action.menu,
        menuEtag: action.menuEtag,
        strings: action.strings,
      };
    case "startFailed":
      return state.phase === "starting" ? { ...state, phase: "startFailed" } : state;
    case "relocalized":
      return { ...withMenu(state, action.menu, action.menuEtag, true), language: action.language, strings: action.strings };
    case "switchOrderType":
      // Basket, coupon and trail stay; the totals key changes, so the basket is re-priced.
      // Each type has its own prices: a price that moved is no news to the guest.
      if (state.phase !== "menu" && state.phase !== "basket") return state;
      return { ...withMenu(state, action.menu, action.menuEtag, false), orderType: action.orderType, strings: action.strings };
    case "menuChecked": {
      if (state.phase !== "basket" || !state.menuCheck) return state;
      const { payKey } = state.menuCheck;
      const checked = { ...state, menuCheck: null };
      // A changed menu drops a waiting pay: the guest sees the message first.
      if (action.refreshed) return withMenu(checked, action.refreshed.menu, action.refreshed.menuEtag, true);
      return payKey ? reduce(checked, { type: "openCheckout", orderKey: payKey }) : checked;
    }
    case "addLine":
      return withOffer({ ...state, basket: addOrMerge(state.basket, action.line) }, action.line);
    case "pickSection":
      return { ...state, sectionPath: [action.sectionId] };
    case "openSubsection":
      if (!state.menu) return state;
      return { ...state, sectionPath: [...trailIds(state.menu, state.sectionPath), action.sectionId] };
    case "sectionBack": {
      if (!state.menu) return state;
      const ids = trailIds(state.menu, state.sectionPath);
      return ids.length > 1 ? { ...state, sectionPath: ids.slice(0, -1) } : state;
    }
    case "openItem":
      return {
        ...state,
        phase: "item",
        offer: null,
        item: {
          productId: action.productId,
          editGuid: action.editGuid ?? null,
          returnTo: state.phase === "basket" ? "basket" : "menu",
          fromOffer: action.fromOffer ?? false,
        },
      };
    case "closeItem":
      return { ...state, phase: state.item?.returnTo ?? "menu", item: null };
    case "saveItem": {
      const editGuid = state.item?.editGuid;
      const basket = editGuid
        ? replaceOrMerge(state.basket, editGuid, action.line)
        : addOrMerge(state.basket, action.line);
      const altered = state.altered.filter((guid) => guid !== editGuid);
      const saved = { ...state, phase: state.item?.returnTo ?? "menu", item: null, basket, altered };
      return offerAfterSave(saved, action.line, state.item);
    }
    case "swapped":
      return {
        ...state,
        basket: replaceOrMerge(state.basket, action.line.guid, action.line),
        offer: crossSellOffer(state, action.line.productId),
      };
    case "swapDone":
      return {
        ...state,
        offer: state.offer?.kind === "swap" ? crossSellOffer(state, state.offer.productId) : null,
      };
    case "crossSellAccepted":
      return { ...state, offer: null, basket: action.lines.reduce(addOrMerge, state.basket) };
    case "crossSellDismissed":
      return { ...state, offer: null };
    case "openBasket":
      return state.basket.length > 0 ? { ...state, phase: "basket", offer: null } : state;
    case "openMenu":
      return { ...state, phase: "menu" };
    case "lineQuantity":
      return {
        ...state,
        basket: state.basket.map((line) =>
          line.guid === action.guid ? { ...line, quantity: Math.max(1, action.quantity) } : line,
        ),
      };
    case "removeLine": {
      const basket = state.basket.filter((line) => line.guid !== action.guid);
      const altered = state.altered.filter((guid) => guid !== action.guid);
      return { ...state, basket, altered, phase: basket.length === 0 && state.phase === "basket" ? "menu" : state.phase };
    }
    case "priced": {
      // A late answer for an older basket is dropped; Go's basket id is kept either way.
      const basketId = action.result.ok ? action.result.data.basketId : state.basketId;
      if (action.key !== totalsKey(state)) return { ...state, basketId };
      const priced = { ...state, basketId, totals: { key: action.key, basket: state.basket, result: action.result } };
      // On "Seu pedido", a basket the Core refuses may be on an old menu: check it, once per basket.
      const refused = !action.result.ok && action.result.code === "VALIDATION_FAILED";
      if (state.phase !== "basket" || !refused || state.recheckedKey === action.key) return priced;
      return { ...priced, recheckedKey: action.key, menuCheck: state.menuCheck ?? { payKey: null } };
    }
    case "basketLost":
      return { ...state, basketId: null, coupon: null, totals: null, checkout: null };
    case "coupon":
      return { ...state, coupon: action.code };
    case "openCheckout": {
      if (state.basket.length === 0 || !currentTotals(state) || basketNeedsChoice(state)) return state;
      // The menu check is still running: pay goes on when it comes back unchanged.
      if (state.menuCheck) return { ...state, menuCheck: { payKey: action.orderKey } };
      const key = totalsKey(state);
      const keep = state.checkout?.key === key;
      return { ...state, phase: "checkout", checkout: keep ? state.checkout : { key, orderKey: action.orderKey } };
    }
    case "placed":
      return { ...state, phase: "success", placed: action.placed };
    case "reset":
      return initialJourney(action.language);
  }
}

/**
 * Identifies what a totals call was for: the lines, the coupon, the language of
 * the names, the order type and the menu (a price can change with nothing else).
 */
export function totalsKey(state: Pick<Journey, "basket" | "coupon" | "language" | "orderType" | "menuEtag">): string {
  return JSON.stringify([state.basket, state.coupon, state.language, state.orderType, state.menuEtag]);
}

/** Some line lacks a choice the menu now requires: the basket cannot be priced or paid. */
export function basketNeedsChoice(state: Pick<Journey, "menu" | "basket">): boolean {
  const { menu } = state;
  return !!menu && state.basket.some((line) => lineMissingChoice(menu, line));
}

/** Go's totals when they match the basket on screen, else null. */
export function currentTotals(state: Journey): TotalsResponse | null {
  return state.totals && state.totals.key === totalsKey(state) && state.totals.result.ok
    ? state.totals.result.data
    : null;
}

/** The totals error for the basket on screen; an older basket's error is not shown. */
export function currentTotalsFailure(state: Journey): Extract<Result<TotalsResponse>, { ok: false }> | null {
  return state.totals && state.totals.key === totalsKey(state) && !state.totals.result.ok ? state.totals.result : null;
}

/** The last total Go priced for this journey (for the basket bar while re-pricing, and journey events). */
export function lastTotal(state: Journey): number | null {
  return state.totals?.result.ok ? state.totals.result.data.total : null;
}

/**
 * Each line's unit as Go last priced it, by line guid: the basket screen keeps
 * showing them while a changed basket is re-priced, instead of blanking every
 * line. A line Go has not priced yet has no entry.
 */
export function lastLineUnits(state: Journey): Map<string, CheckItem | null> {
  return state.totals?.result.ok ? lineUnits(state.totals.basket, state.totals.result.data) : new Map();
}

const trailIds = (menu: KioskMenu, path: string[]) => resolveTrail(menu, path).map((s) => s.id);

/** A reloaded menu has the same ids: the trail stays, cut where a section left it. */
const keptTrail = (menu: KioskMenu, path: string[]) => (path.length > 0 ? trailIds(menu, path) : []);

/**
 * The journey on another menu (a menu change, a language or an order type): every
 * basket line is fitted to it, and the lines that came out different join `altered`.
 */
function withMenu(state: Journey, menu: KioskMenu, menuEtag: string | null, prices: boolean): Journey {
  const fitted = state.menu ? fitBasket(state.menu, menu, state.basket, prices) : { lines: state.basket, altered: [] };
  const altered = [...new Set([...state.altered, ...fitted.altered])];
  return { ...state, menu, menuEtag, basket: fitted.lines, altered, sectionPath: keptTrail(menu, state.sectionPath) };
}

/** A saved line brings its offers, unless it was an edit or was picked on the cross-sell sheet. */
function offerAfterSave(saved: Journey, line: BasketLine, item: Journey["item"]): Journey {
  if (item?.editGuid || item?.fromOffer) return saved;
  return withOffer(saved, line);
}

/** After a product is added: its swap sell first, else its cross-sells. */
function withOffer(state: Journey, line: BasketLine): Journey {
  const product = state.menu && findProduct(state.menu, line.productId);
  if (product?.swapSell) {
    const available = product.swapSell.productIds.some((id) => findProduct(state.menu!, id)?.available);
    if (available) return { ...state, offer: { kind: "swap", guid: line.guid, productId: product.id } };
  }
  return { ...state, offer: crossSellOffer(state, line.productId) };
}

/**
 * Cross-sells of `productId` worth showing: some available. One already in the
 * basket is offered again (each guest orders their own drink); taking it adds one.
 */
function crossSellOffer(state: Journey, productId: string): Journey["offer"] {
  if (!state.menu) return null;
  const ids = findProduct(state.menu, productId)?.crossSellIds ?? [];
  const offered = ids.filter((id) => findProduct(state.menu!, id)?.available);
  return offered.length > 0 ? { kind: "crossSell", productId } : null;
}

const sameChoices = (a: BasketLine, b: BasketLine) =>
  a.productId === b.productId && JSON.stringify(a.picks) === JSON.stringify(b.picks);

/** Adds a line, or bumps the quantity of an identical one. */
function addOrMerge(basket: BasketLine[], line: BasketLine): BasketLine[] {
  const twin = basket.find((existing) => sameChoices(existing, line));
  if (!twin) return [...basket, line];
  return basket.map((existing) =>
    existing === twin ? { ...existing, quantity: existing.quantity + line.quantity } : existing,
  );
}

/** Saves an edited line: if it now matches another line, the two become one; else it keeps its place. */
function replaceOrMerge(basket: BasketLine[], editGuid: string, line: BasketLine): BasketLine[] {
  const others = basket.filter((existing) => existing.guid !== editGuid);
  if (others.some((existing) => sameChoices(existing, line))) return addOrMerge(others, line);
  return basket.map((existing) => (existing.guid === editGuid ? line : existing));
}
