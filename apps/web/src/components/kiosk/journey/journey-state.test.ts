import { describe, expect, it } from "vitest";

import { type KioskMenu, type MenuOption, type Product, readMenu } from "@/lib/kiosk/menu-graph";

import { now } from "../../../../mock/state";
import { guestMenu } from "../../../../mock/v2/menu";
import {
  basketNeedsChoice,
  currentTotals,
  currentTotalsFailure,
  initialJourney,
  type Journey,
  type JourneyAction,
  journeyReducer,
  lastTotal,
  totalsKey,
} from "./journey-state";
import { deepMenu, journeyAt, line, menu, pricedAt, strings, totals } from "./test-journey";

const burger = line("1001");
const pint = line("2010");

describe("journeyReducer (v2)", () => {
  it("goes from the tap straight to the menu when take-out is not served: dine-in, no choice", () => {
    const tapped = journeyReducer(initialJourney("pt-BR"), { type: "start" });
    expect([tapped.phase, tapped.orderType]).toEqual(["starting", "DINEIN"]);
    expect(journeyAt().phase).toBe("menu");
  });

  it("merges an identical line instead of adding another", () => {
    const journey = journeyAt({ type: "addLine", line: pint }, { type: "addLine", line: { ...pint, guid: "other" } });
    expect(journey.basket).toEqual([{ ...pint, quantity: 2 }]);
  });

  it("offers the swap sell first, then the cross-sells; 'Não, obrigado' skips them for that product only", () => {
    const added = journeyAt({ type: "addLine", line: burger });
    expect(added.offer).toEqual({ kind: "swap", guid: burger.guid, productId: "1001" });
    const kept = journeyReducer(added, { type: "swapDone" });
    expect(kept.offer).toEqual({ kind: "crossSell", productId: "1001" });
    const off = journeyReducer(kept, { type: "crossSellDismissed" });
    expect(off.offer).toBeNull();
    const next = journeyReducer(off, { type: "addLine", line: { ...burger, guid: "b2", picks: [{ groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 1 }] } });
    expect(next.offer).toEqual({ kind: "swap", guid: "b2", productId: "1001" });
    expect(journeyReducer(next, { type: "swapDone" }).offer).toEqual({ kind: "crossSell", productId: "1001" });
  });

  it("a taken swap replaces the line and goes on to cross-sells", () => {
    const added = journeyAt({ type: "addLine", line: burger });
    const swapped = journeyReducer(added, { type: "swapped", line: { ...burger, productId: "1003" } });
    expect(swapped.basket.map((l) => l.productId)).toEqual(["1003"]);
    expect(swapped.offer).toBeNull(); // 1003 has no cross-sells
  });

  it("a product picked on the cross-sell sheet brings no sheet of its own; the next menu add does again", () => {
    const offered = journeyAt({ type: "addLine", line: burger }, { type: "swapDone" });
    // 1001 has a swap and a cross-sell of its own: opened from the sheet, it offers neither.
    const chosen = journeyReducer(offered, { type: "openItem", productId: "1001", fromOffer: true });
    const saved = journeyReducer(chosen, { type: "saveItem", line: { ...burger, guid: "offered" } });
    expect([saved.phase, saved.offer]).toEqual(["menu", null]);

    const next = journeyReducer(saved, { type: "openItem", productId: "1001" });
    const picked = journeyReducer(next, { type: "saveItem", line: { ...burger, guid: "from-menu" } });
    expect(picked.offer?.kind).toBe("swap");
  });

  it("suggests a cross-sell already in the basket again, and taking it adds one more", () => {
    const first = journeyAt({ type: "addLine", line: burger }, { type: "swapDone" }, { type: "crossSellAccepted", lines: [line("2001")] });
    const second = journeyReducer(journeyReducer(first, { type: "addLine", line: { ...burger, guid: "b2" } }), { type: "swapDone" });
    expect(second.offer).toEqual({ kind: "crossSell", productId: "1001" });
    const taken = journeyReducer(second, { type: "crossSellAccepted", lines: [{ ...line("2001"), guid: "c2" }] });
    expect(taken.basket.find((l) => l.productId === "2001")?.quantity).toBe(2);
  });

  it("keeps Go's totals only for the basket they priced, and Go's basket id always", () => {
    const journey = journeyAt({ type: "addLine", line: pint });
    const stale: JourneyAction = { type: "priced", key: "older", result: { ok: true, data: totals(9, { basketId: "B-9" }) } };
    const afterStale = journeyReducer(journey, stale);
    expect(currentTotals(afterStale)).toBeNull();
    expect(afterStale.basketId).toBe("B-9");
    const priced = journeyReducer(journey, pricedAt(journey, 5.2));
    expect(currentTotals(priced)?.total).toBe(5.2);
    // A change makes them stale; the last total stays for the bar, greyed.
    const changed = journeyReducer(priced, { type: "lineQuantity", guid: pint.guid, quantity: 2 });
    expect(currentTotals(changed)).toBeNull();
    expect(lastTotal(changed)).toBe(5.2);
  });

  it("shows a totals failure only for the basket on screen", () => {
    const journey = journeyAt({ type: "addLine", line: pint });
    const failed = journeyReducer(journey, {
      type: "priced",
      key: totalsKey(journey),
      result: { ok: false, code: "ITEM_UNAVAILABLE", detail: "2010" },
    });
    expect(currentTotalsFailure(failed)?.code).toBe("ITEM_UNAVAILABLE");
    expect(currentTotalsFailure(journeyReducer(failed, { type: "removeLine", guid: pint.guid }))).toBeNull();
  });

  it("a lost basket drops its id and its coupon", () => {
    const journey = journeyAt({ type: "addLine", line: pint });
    const withCoupon = journeyReducer(journeyReducer(journey, pricedAt(journey, 5.2)), { type: "coupon", code: "BEMVINDO10" });
    const lost = journeyReducer(withCoupon, { type: "basketLost" });
    expect([lost.basketId, lost.coupon, lost.totals]).toEqual([null, null, null]);
  });

  it("opens checkout only on priced totals, and keeps the order key while the basket stays", () => {
    const journey = journeyAt({ type: "addLine", line: pint });
    expect(journeyReducer(journey, { type: "openCheckout", orderKey: "k1" }).phase).toBe("menu");
    const priced = journeyReducer(journey, pricedAt(journey, 5.2));
    const open = journeyReducer(priced, { type: "openCheckout", orderKey: "k1" });
    expect(open.phase).toBe("checkout");
    const back = journeyReducer(open, { type: "openBasket" });
    expect(journeyReducer(back, { type: "openCheckout", orderKey: "k2" }).checkout?.orderKey).toBe("k1");
  });

  it("removing the last line from the basket goes back to the menu", () => {
    const journey = journeyAt({ type: "addLine", line: pint }, { type: "crossSellDismissed" }, { type: "openBasket" });
    expect(journeyReducer(journey, { type: "removeLine", guid: pint.guid }).phase).toBe("menu");
  });
});

describe("journeyReducer: take-out (COM-204)", () => {
  const started: JourneyAction = {
    type: "started",
    orderNonce: "00000000-0000-4000-8000-000000000001",
    journeyStartedTimestamp: null,
    menu,
    menuEtag: null,
    strings,
  };
  const play = (journey: Journey, ...actions: JourneyAction[]) => actions.reduce(journeyReducer, journey);
  const chosen = (orderType: Journey["orderType"]) =>
    play(initialJourney("pt-BR"), { type: "start", askOrderType: true }, { type: "pickOrderType", orderType }, started);
  const switchTo = (orderType: Journey["orderType"]): JourneyAction => ({
    type: "switchOrderType",
    orderType,
    menu,
    menuEtag: null,
    strings,
  });

  it("starts as dine-in", () => {
    expect(initialJourney("pt-BR").orderType).toBe("DINEIN");
  });

  it("the tap opens the choice, and the choice starts the journey with its type", () => {
    const tapped = journeyReducer(initialJourney("pt-BR"), { type: "start", askOrderType: true });
    expect(tapped.phase).toBe("orderType");
    const picked = journeyReducer(tapped, { type: "pickOrderType", orderType: "TAKE_OUT" });
    expect([picked.phase, picked.orderType]).toEqual(["starting", "TAKE_OUT"]);
    expect(journeyReducer(picked, started).orderType).toBe("TAKE_OUT");
  });

  it("a type is picked only on the choice screen", () => {
    const menuPhase = journeyAt();
    expect(journeyReducer(menuPhase, { type: "pickOrderType", orderType: "TAKE_OUT" })).toBe(menuPhase);
  });

  it("a failed start, tried again, keeps the type picked", () => {
    const failed = play(
      initialJourney("pt-BR"),
      { type: "start", askOrderType: true },
      { type: "pickOrderType", orderType: "TAKE_OUT" },
      { type: "startFailed" },
    );
    const again = journeyReducer(failed, { type: "start", askOrderType: true });
    expect([again.phase, again.orderType]).toEqual(["starting", "TAKE_OUT"]);
  });

  it("a switch on the menu keeps the basket, the coupon and the trail, and changes totalsKey", () => {
    const before = play(
      chosen("DINEIN"),
      { type: "addLine", line: pint },
      { type: "crossSellDismissed" },
      { type: "coupon", code: "BEMVINDO10" },
      { type: "pickSection", sectionId: "100" },
      { type: "openSubsection", sectionId: "110" },
    );
    const priced = journeyReducer(before, pricedAt(before, 5.2));
    const switched = journeyReducer(priced, switchTo("TAKE_OUT"));
    expect(switched.orderType).toBe("TAKE_OUT");
    expect(switched.basket).toEqual(before.basket);
    expect(switched.coupon).toBe("BEMVINDO10");
    expect(switched.sectionPath).toEqual(["100", "110"]);
    expect(totalsKey(switched)).not.toBe(totalsKey(priced));
    // The dine-in totals are no longer current; the bar keeps the last total, greyed.
    expect(currentTotals(switched)).toBeNull();
    expect(lastTotal(switched)).toBe(5.2);
  });

  it("a switch on the basket screen stays on the basket", () => {
    const onBasket = play(chosen("TAKE_OUT"), { type: "addLine", line: pint }, { type: "openBasket" });
    const switched = journeyReducer(onBasket, switchTo("DINEIN"));
    expect([switched.phase, switched.orderType]).toEqual(["basket", "DINEIN"]);
  });

  it("ignores a switch outside the menu and the basket: the type is fixed once checkout opens", () => {
    const journey = journeyReducer(chosen("DINEIN"), { type: "addLine", line: pint });
    const checkout = journeyReducer(journeyReducer(journey, pricedAt(journey, 5.2)), {
      type: "openCheckout",
      orderKey: "k1",
    });
    expect(checkout.phase).toBe("checkout");
    expect(journeyReducer(checkout, switchTo("TAKE_OUT"))).toBe(checkout);
    const item = journeyReducer(chosen("DINEIN"), { type: "openItem", productId: "2010" });
    expect(journeyReducer(item, switchTo("TAKE_OUT"))).toBe(item);
    const attract = initialJourney("pt-BR");
    expect(journeyReducer(attract, switchTo("TAKE_OUT"))).toBe(attract);
  });

  it("reset goes back to dine-in", () => {
    const takeOut = chosen("TAKE_OUT");
    expect(journeyReducer(takeOut, { type: "reset", language: "pt-BR" }).orderType).toBe("DINEIN");
  });
});

describe("journeyReducer: the section trail (subcategories, COM-202)", () => {
  const deep = (...actions: JourneyAction[]) =>
    journeyAt({ type: "relocalized", language: "pt-BR", menu: deepMenu, menuEtag: null, strings }, ...actions);

  it("starts on the first category, with an empty trail", () => {
    expect(journeyAt().sectionPath).toEqual([]);
  });

  it("enters a subcategory, then a deeper one, and goes back one level at a time", () => {
    const inB = deep({ type: "pickSection", sectionId: "A" }, { type: "openSubsection", sectionId: "B" });
    expect(inB.sectionPath).toEqual(["A", "B"]);
    const inC = journeyReducer(inB, { type: "openSubsection", sectionId: "C" });
    expect(inC.sectionPath).toEqual(["A", "B", "C"]);
    const back = journeyReducer(inC, { type: "sectionBack" });
    expect(back.sectionPath).toEqual(["A", "B"]);
    expect(journeyReducer(back, { type: "sectionBack" }).sectionPath).toEqual(["A"]);
  });

  it("enters a subcategory of the first category before any pick", () => {
    expect(deep({ type: "openSubsection", sectionId: "B" }).sectionPath).toEqual(["A", "B"]);
  });

  it("does nothing on back at the top level", () => {
    const top = deep({ type: "pickSection", sectionId: "E" });
    expect(journeyReducer(top, { type: "sectionBack" })).toBe(top);
    const first = deep();
    expect(journeyReducer(first, { type: "sectionBack" })).toBe(first);
  });

  it("picking another category on the rail goes back to its top", () => {
    const inC = deep({ type: "openSubsection", sectionId: "B" }, { type: "openSubsection", sectionId: "C" });
    expect(journeyReducer(inC, { type: "pickSection", sectionId: "E" }).sectionPath).toEqual(["E"]);
    expect(journeyReducer(inC, { type: "pickSection", sectionId: "A" }).sectionPath).toEqual(["A"]);
  });

  it("returns to the same subcategory after an item is opened and closed", () => {
    const inside = journeyAt({ type: "pickSection", sectionId: "100" }, { type: "openSubsection", sectionId: "110" });
    const item = journeyReducer(inside, { type: "openItem", productId: "1002" });
    const closed = journeyReducer(item, { type: "closeItem" });
    expect([closed.phase, closed.sectionPath]).toEqual(["menu", ["100", "110"]]);
  });

  it("clears the trail on reset (the journey's end and the idle reset)", () => {
    const inside = journeyAt({ type: "pickSection", sectionId: "100" }, { type: "openSubsection", sectionId: "110" });
    expect(journeyReducer(inside, { type: "reset", language: "pt-BR" }).sectionPath).toEqual([]);
  });

  it("keeps the trail across a language switch (same ids)", () => {
    const inside = journeyAt({ type: "pickSection", sectionId: "100" }, { type: "openSubsection", sectionId: "110" });
    const relocalized = journeyReducer(inside, { type: "relocalized", language: "en", menu, menuEtag: null, strings });
    expect(relocalized.sectionPath).toEqual(["100", "110"]);
  });

  it("keeps the trail across an order-type switch (same ids)", () => {
    const inside = journeyAt({ type: "pickSection", sectionId: "100" }, { type: "openSubsection", sectionId: "110" });
    const switched = journeyReducer(inside, { type: "switchOrderType", orderType: "TAKE_OUT", menu, menuEtag: null, strings });
    expect(switched.sectionPath).toEqual(["100", "110"]);
  });

  it("cuts the trail on an order-type switch where a section left the menu", () => {
    const inC = deep({ type: "openSubsection", sectionId: "B" }, { type: "openSubsection", sectionId: "C" });
    const withoutB = { ...deepMenu, sections: [{ ...deepMenu.sections[0], sections: [] }, deepMenu.sections[1]] };
    const switched = journeyReducer(inC, { type: "switchOrderType", orderType: "TAKE_OUT", menu: withoutB, menuEtag: null, strings });
    expect(switched.sectionPath).toEqual(["A"]);
  });

  it("cuts the trail to the deepest level that still exists after a reload", () => {
    const inC = deep({ type: "openSubsection", sectionId: "B" }, { type: "openSubsection", sectionId: "C" });
    const withoutB = { ...deepMenu, sections: [{ ...deepMenu.sections[0], sections: [] }, deepMenu.sections[1]] };
    const reloaded = journeyReducer(inC, { type: "relocalized", language: "en", menu: withoutB, menuEtag: null, strings });
    expect(reloaded.sectionPath).toEqual(["A"]);
  });
});

describe("journeyReducer: the menu changes mid-order (COM-209)", () => {
  const withProduct = (id: string, change: (product: Product) => Product): KioskMenu => ({
    ...menu,
    products: { ...menu.products, [id]: change(menu.products[id]) },
  });
  // The pint costs more on the new menu.
  const pricier = withProduct("2010", (p) => ({ ...p, price: p.price + 1 }));
  // The pint now asks for ice, a required choice with no default.
  const ice = (id: string): MenuOption => ({
    id,
    type: "ITEM",
    name: id,
    kitchenName: id,
    price: 0,
    available: true,
    defaultQuantity: 0,
    minChoices: 0,
    maxChoices: 1,
    groups: [],
  });
  const withIce = withProduct("2010", (p) => ({
    ...p,
    groups: [
      { key: "2010/G-ICE", id: "G-ICE", kind: "MODIFIERS", name: "Gelo", modifierType: "MODI", min: 1, max: 1, options: [ice("ICE"), ice("NO-ICE")] },
    ],
  }));
  const refreshed = (to: KioskMenu): JourneyAction => ({ type: "menuChecked", refreshed: { menu: to, menuEtag: '"menu-2"' } });
  const unchanged: JourneyAction = { type: "menuChecked", refreshed: null };
  const atBasket = (...actions: JourneyAction[]) =>
    journeyAt({ type: "addLine", line: pint }, { type: "crossSellDismissed" }, { type: "openBasket" }, ...actions);
  const refusedAt = (journey: Journey): JourneyAction => ({
    type: "priced",
    key: totalsKey(journey),
    result: { ok: false, code: "VALIDATION_FAILED" },
  });

  it("every opening of 'Seu pedido' checks the menu, and leaving it drops the check", () => {
    const open = atBasket();
    expect(open.menuCheck).toEqual({ payKey: null });
    const left = journeyReducer(open, { type: "openMenu" });
    expect(left.menuCheck).toBeNull();
    expect(journeyReducer(left, { type: "openBasket" }).menuCheck).toEqual({ payKey: null });
    const fromItem = [
      unchanged,
      { type: "openItem", productId: "2010", editGuid: pint.guid },
      { type: "closeItem" },
    ] satisfies JourneyAction[];
    expect(fromItem.reduce(journeyReducer, open).menuCheck).toEqual({ payKey: null });
  });

  it("an unchanged menu changes nothing, and a pay tapped meanwhile goes on once the check is back", () => {
    const open = atBasket();
    const priced = journeyReducer(open, pricedAt(open, 5.2));
    const waiting = journeyReducer(priced, { type: "openCheckout", orderKey: "k-1" });
    expect([waiting.phase, waiting.menuCheck]).toEqual(["basket", { payKey: "k-1" }]);
    const paying = journeyReducer(waiting, unchanged);
    expect([paying.phase, paying.checkout?.orderKey, paying.altered]).toEqual(["checkout", "k-1", []]);
    expect(paying.basket).toBe(priced.basket);
  });

  it("a changed menu fits the lines and tags the one that changed; a pay tapped meanwhile is dropped", () => {
    const open = atBasket({ type: "addLine", line: burger }, { type: "crossSellDismissed" });
    const waiting = journeyReducer(journeyReducer(open, pricedAt(open, 9)), { type: "openCheckout", orderKey: "k-1" });
    const changed = journeyReducer(waiting, refreshed(pricier));
    expect(changed.phase).toBe("basket");
    expect(changed.menuCheck).toBeNull();
    expect(changed.menu).toBe(pricier);
    expect(changed.menuEtag).toBe('"menu-2"');
    expect(changed.altered).toEqual([pint.guid]);
  });

  it("a price-only change tags the line and asks for new totals, though no pick moved", () => {
    const open = atBasket();
    const priced = journeyReducer(open, pricedAt(open, 5.2));
    const changed = journeyReducer(priced, refreshed(pricier));
    expect(changed.basket).toEqual(priced.basket);
    expect(changed.altered).toEqual([pint.guid]);
    expect(currentTotals(changed)).toBeNull();
    expect(totalsKey(changed)).not.toBe(totalsKey(priced));
  });

  it("'Mudou' goes away when the guest edits and saves the line, or removes it", () => {
    const tagged = atBasket(refreshed(pricier));
    expect(tagged.altered).toEqual([pint.guid]);
    const saved = [
      { type: "openItem", productId: "2010", editGuid: pint.guid },
      { type: "saveItem", line: pint },
    ] satisfies JourneyAction[];
    expect(saved.reduce(journeyReducer, tagged).altered).toEqual([]);
    expect(journeyReducer(tagged, { type: "removeLine", guid: pint.guid }).altered).toEqual([]);
  });

  it("a line that needs a new choice blocks pay until the guest makes it", () => {
    const tagged = atBasket(refreshed(withIce));
    expect(tagged.altered).toEqual([pint.guid]);
    expect(basketNeedsChoice(tagged)).toBe(true);
    const priced = journeyReducer(tagged, pricedAt(tagged, 5.2));
    expect(journeyReducer(priced, { type: "openCheckout", orderKey: "k-1" }).phase).toBe("basket");
    const withChoice = { ...pint, picks: [{ groupKey: "2010/G-ICE", optionId: "ICE", quantity: 1 }] };
    const fixed = [
      { type: "openItem", productId: "2010", editGuid: pint.guid },
      { type: "saveItem", line: withChoice },
    ] satisfies JourneyAction[];
    const done = fixed.reduce(journeyReducer, tagged);
    expect([basketNeedsChoice(done), done.altered]).toEqual([false, []]);
  });

  it("a basket the Core refuses on 'Seu pedido' checks the menu once, never in a loop", () => {
    const open = journeyReducer(atBasket(), unchanged);
    const checking = journeyReducer(open, refusedAt(open));
    expect(checking.menuCheck).toEqual({ payKey: null });
    const shown = journeyReducer(checking, unchanged);
    expect([shown.menuCheck, currentTotalsFailure(shown)?.code]).toEqual([null, "VALIDATION_FAILED"]);
    // "Tentar de novo" refused again: the same basket, so no second check.
    expect(journeyReducer(shown, refusedAt(shown)).menuCheck).toBeNull();
  });

  it("a basket refused on the menu or item screen does not check the menu", () => {
    const onMenu = journeyAt({ type: "addLine", line: pint });
    expect(journeyReducer(onMenu, refusedAt(onMenu)).menuCheck).toBeNull();
  });

  it("an answer that comes back after the guest left 'Seu pedido' is ignored", () => {
    const left = journeyReducer(atBasket(), { type: "openMenu" });
    const late = journeyReducer(left, refreshed(pricier));
    expect([late.menu, late.altered]).toEqual([menu, []]);
  });

  it("a language switch fits too: an unchanged menu tags nothing, a changed one does", () => {
    const english = readMenu(guestMenu(now(), "en")!);
    const switched = journeyReducer(atBasket(), { type: "relocalized", language: "en", menu: english, menuEtag: null, strings });
    expect([switched.altered, switched.basket]).toEqual([[], [pint]]);
    const changed = journeyReducer(atBasket(), { type: "relocalized", language: "en", menu: pricier, menuEtag: null, strings });
    expect(changed.altered).toEqual([pint.guid]);
  });

  it("an order-type switch is no news for a price, but still fits the lines", () => {
    const priced = journeyReducer(atBasket(), { type: "switchOrderType", orderType: "TAKE_OUT", menu: pricier, menuEtag: null, strings });
    expect(priced.altered).toEqual([]);
    const choice = journeyReducer(atBasket(), { type: "switchOrderType", orderType: "TAKE_OUT", menu: withIce, menuEtag: null, strings });
    expect(choice.altered).toEqual([pint.guid]);
  });

  it("a new journey starts clean", () => {
    const tagged = atBasket(refreshed(pricier));
    const next = journeyReducer(tagged, { type: "reset", language: "pt-BR" });
    expect([next.altered, next.menuEtag, next.menuCheck, next.recheckedKey]).toEqual([[], null, null, null]);
  });
});
