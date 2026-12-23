"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useReducer, useRef, useState, useTransition } from "react";

import {
  beginJourney,
  priceBasket,
  recordJourneyEvent,
  refreshMenu,
  removeCoupon,
  switchLanguage,
} from "@/app/kiosk/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { basketUnits, toOrderItems } from "@/lib/kiosk/basket";
import { swapTo } from "@/lib/kiosk/builder";
import { findProduct, type KioskOrderType, readMenu } from "@/lib/kiosk/menu-graph";
import { BUNDLED, type Language } from "@/lib/kiosk/strings";

import { AttractLanguagePill } from "../attract-language-pill";
import { BasketScreen, CancelDialog } from "./basket-screen";
import { CheckoutFlow } from "./checkout-flow";
import { CouponRow, CouponSheet } from "./coupon-sheet";
import { CrossSellSheet } from "./cross-sell-sheet";
import { IdleGuard } from "./idle-guard";
import { ItemScreen } from "./item-screen";
import {
  basketNeedsChoice,
  currentTotals,
  initialJourney,
  type Journey,
  journeyReducer,
  lastTotal,
  totalsKey,
} from "./journey-state";
import { MenuScreen, type MenuScroll } from "./menu-screen";
import { OrderTypeScreen } from "./order-type-screen";
import { preloadMenuPhotos } from "./photo-preload";
import { SuccessScreen } from "./success-screen";
import { SwapSellSheet } from "./swap-sell-sheet";

export type KioskSettings = {
  brand: string;
  logo: string | null;
  /** The opening screen's subtitle per language, under the name on the order-type screen. */
  tagline: Record<Language, string>;
  defaultLanguage: Language;
  languages: Language[];
  /** idleTimerIntervalMilliseconds; 0 turns the idle warning off. */
  idleMs: number;
  /** A Point terminal is set for this kiosk (`paymentTerminalId`). */
  cardAvailable: boolean;
  /** Minutes told to the guest for the store's current pace, if any. */
  waitMinutes: number | null;
  /** The store's invoice notice per language (no NFC-e in the pilot). */
  invoiceNotice: Record<Language, string>;
};

/** Phases where idle checking runs (not on attract, payment or success). */
const IDLE_PHASES = new Set(["orderType", "startFailed", "menu", "item", "basket", "checkout"]);
/** Phases where the basket is priced by Go after every change. */
const PRICED_PHASES = new Set(["menu", "item", "basket"]);
/** Waits for the guest to stop tapping before pricing the basket. */
const TOTALS_DEBOUNCE_MS = 400;
/**
 * The menu check of "Seu pedido" (normally a 304 in tens of milliseconds) is
 * given up after this: a slow Core never holds the guest, and the payment's
 * own guards stay.
 */
const MENU_CHECK_TIMEOUT_MS = 3_000;

/** The attract screen re-reads the config every 45 s, so the kiosk closes by itself. */
const GATE_RECHECK_MS = 45_000;
/** A language changed on the attract screen reverts after 30 s. */
const LANGUAGE_RESET_MS = 30_000;
/**
 * The choice's two cards sit where the guest may have just tapped: a double tap on the
 * attract screen would pick a type with its second tap, so the choice ignores taps this soon.
 */
const ORDER_TYPE_TAP_GUARD_MS = 400;
/**
 * The choice has no way back on screen: with the store's idle warning off, it
 * still asks "Ainda está aí?" after this, so no guest finds it left open.
 */
const ORDER_TYPE_IDLE_MS = 60_000;

function idleTimeoutFor(phase: Journey["phase"], idleMs: number) {
  if (phase !== "orderType") return idleMs;
  return idleMs || ORDER_TYPE_IDLE_MS;
}

/**
 * The guest journey on Core v2, from the tap on the attract screen on. Every
 * step after the tap is one client-side flow over the menu loaded at start,
 * moved to a new menu when "Seu pedido" finds the Core's has changed (COM-209);
 * the server is called only through the kiosk's Server Actions, and every
 * amount on screen comes back from `POST /v2/totals`. `attract` holds the
 * attract screen (a Server Component) rendered once per language. `takeOut`
 * says the Core API serves take-out (`isServed("take-out")`): only then the tap
 * asks eat in or take away and the pill switches the type (COM-204).
 */
/**
 * The coupon row on "Seu pedido" is hidden (the shop's feedback, 9 Dec 2026). The
 * sheet, its actions and the journey's coupon stay: `true` brings the row back.
 */
const COUPON_ON_BASKET = false;

export function KioskJourney({
  settings,
  attract,
  takeOut,
  removedNote,
}: {
  settings: KioskSettings;
  attract: Record<Language, ReactNode>;
  takeOut: boolean;
  /** Write the "sem X" note on every line (`option-kinds` unserved, see `toOrderItems`). */
  removedNote: boolean;
}) {
  const router = useRouter();
  const [journey, dispatch] = useReducer(journeyReducer, settings.defaultLanguage, initialJourney);
  const [, startTransition] = useTransition();
  const { phase, language } = journey;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  // A failed language change says so and offers to try the same change again,
  // on the screen it failed on.
  const [languageError, setLanguageError] = useState<{ language: Language; phase: string } | null>(null);
  // True while the checkout waits on Go, the guest's phone or the terminal (no idle reset there).
  const [paying, setPaying] = useState(false);
  // True while the pill reloads the menu for the other order type.
  const [switching, setSwitching] = useState(false);
  // The screen a type switch failed on: a notice there offers the switch again.
  const [switchError, setSwitchError] = useState<string | null>(null);
  // When the choice screen opened (ORDER_TYPE_TAP_GUARD_MS).
  const orderTypeShownAt = useRef(0);
  // Where the menu was scrolled, so back from an item or the basket lands there.
  // A ref, not reducer state: the menu writes it on every scroll and nothing re-renders.
  const menuScrollRef = useRef<MenuScroll | null>(null);
  const [totalsAttempt, setTotalsAttempt] = useState(0);
  const key = totalsKey(journey);
  // A line short of a choice the menu now requires would be refused: it waits for the guest.
  const needsTotals = PRICED_PHASES.has(phase) && journey.basket.length > 0 && !basketNeedsChoice(journey);
  const checkingMenu = phase === "basket" && journey.menuCheck !== null;

  // A journey that ended (success, cancel, idle) takes its scroll position with it.
  useEffect(() => {
    if (phase === "attract") menuScrollRef.current = null;
  }, [phase]);

  // The Core prices the basket after every change (SPEC 5.5). The item screen's price
  // is display only (SPEC 4.2): every amount charged comes from here.
  useEffect(() => {
    if (!needsTotals || !journey.menu) return;
    let live = true;
    const { menu, basket, basketId, orderType } = journey;
    const timer = setTimeout(() => {
      priceBasket({ basketId, items: toOrderItems(menu, basket, removedNote), language, orderType })
        .catch(() => ({ ok: false as const, code: "CORE_UNAVAILABLE" as const }))
        .then((result) => {
          if (!live) return;
          if (!result.ok && result.code === "NOT_FOUND" && basketId) {
            // Go forgot the basket: start a new one (the coupon went with it).
            dispatch({ type: "basketLost" });
            setTotalsAttempt((n) => n + 1);
          } else {
            dispatch({ type: "priced", key, result });
          }
        });
    }, TOTALS_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `key` covers lines, coupon, language and order type; `totalsAttempt` is the retry button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsTotals, key, totalsAttempt]);

  // "Seu pedido" asks the Core whether the menu changed since the journey loaded it
  // (design 2026-12-10-kiosk-menu-change-mid-order, 5.2): on every opening, and once
  // after the Core refused the basket. The reducer starts and drops the check; an
  // answer for a screen the guest left, or one that fails or is late, changes nothing.
  useEffect(() => {
    if (!checkingMenu) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), MENU_CHECK_TIMEOUT_MS);
    });
    const { orderType, menuEtag } = journey;
    void Promise.race([refreshMenu({ language, orderType, etag: menuEtag }).catch(() => null), late]).then((result) => {
      clearTimeout(timer);
      if (!live) return;
      const changed = result?.ok && result.data.changed ? result.data : null;
      dispatch({
        type: "menuChecked",
        refreshed: changed && {
          menu: readMenu(changed.menu, changed.kitchenNames, orderType),
          menuEtag: changed.etag,
        },
      });
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // The check is for this language, order type and menu; another one starts its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkingMenu, language, journey.orderType, journey.menuEtag]);

  // Once the menu is here, all its photos go to the browser in the background,
  // so a category or an item opens with its photo already loaded (COM-173).
  const { menu } = journey;
  useEffect(() => {
    if (!menu) return;
    return preloadMenuPhotos(menu).cancel;
  }, [menu]);

  useEffect(() => {
    if (phase !== "attract" || language === settings.defaultLanguage) return;
    const timer = setTimeout(() => dispatch({ type: "language", language: settings.defaultLanguage }), LANGUAGE_RESET_MS);
    return () => clearTimeout(timer);
  }, [phase, language, settings.defaultLanguage]);

  /** The tap on the attract screen, or "Começar de novo": asks where first when take-out is served. */
  function start() {
    if (phase !== "attract" && phase !== "startFailed") return;
    if (phase === "attract" && takeOut) {
      orderTypeShownAt.current = Date.now();
      return dispatch({ type: "start", askOrderType: true });
    }
    dispatch({ type: "start" });
    begin(journey.orderType);
  }

  function pickOrderType(orderType: KioskOrderType) {
    if (phase !== "orderType" || Date.now() - orderTypeShownAt.current < ORDER_TYPE_TAP_GUARD_MS) return;
    dispatch({ type: "pickOrderType", orderType });
    begin(orderType);
  }

  /** Records the journey and loads the menu for `orderType`, once. */
  function begin(orderType: KioskOrderType) {
    startTransition(async () => {
      const result = await beginJourney(language, orderType).catch(() => null);
      if (result?.ok) {
        const { menu, kitchenNames, ...rest } = result.data;
        dispatch({ type: "started", ...rest, menu: readMenu(menu, kitchenNames, orderType) });
      } else if (result?.code === "NO_ACTIVE_MENU") {
        // Closed since the last config check: the gate shows the closed screen.
        dispatch({ type: "reset", language: settings.defaultLanguage });
        router.refresh();
      } else {
        dispatch({ type: "startFailed" });
      }
    });
  }

  function reset() {
    setConfirmCancel(false);
    setPaying(false);
    setCouponOpen(false);
    // A notice left from the last guest would come back on the next guest's menu.
    setLanguageError(null);
    setSwitchError(null);
    dispatch({ type: "reset", language: settings.defaultLanguage });
  }

  /** Ends a journey that produced no order and records why. */
  function endJourney(type: "RESET" | "IDLE_TIMEOUT" | "CANCELLED_BY_GUEST") {
    if (journey.orderNonce) void recordJourneyEvent(journey.orderNonce, type, lastTotal(journey)).catch(() => {});
    reset();
  }

  /** The cancel button: an empty order just ends, anything else asks first. */
  function askCancel() {
    if (journey.basket.length === 0) endJourney("CANCELLED_BY_GUEST");
    else setConfirmCancel(true);
  }

  function changeLanguage(next: Language) {
    if (next === language) return;
    if (!journey.menu) {
      dispatch({ type: "language", language: next });
      return;
    }
    setLanguageError(null);
    startTransition(async () => {
      // A Server Action that never reached the BFF (kiosk offline) rejects: same as a failure.
      const { orderType } = journey;
      const result = await switchLanguage(next, orderType).catch(() => null);
      if (result?.ok) {
        const { menu, kitchenNames, strings, menuEtag } = result.data;
        dispatch({
          type: "relocalized",
          language: next,
          menu: readMenu(menu, kitchenNames, orderType),
          menuEtag,
          strings,
        });
      } else {
        setLanguageError({ language: next, phase });
      }
    });
  }

  /**
   * The pill: reloads the menu for the other type, like a language change, and
   * the basket is re-priced after (the totals key holds the type). A reload that
   * fails keeps the type and the menu, and a notice offers the switch again.
   */
  function switchOrderType() {
    if (switching || (phase !== "menu" && phase !== "basket")) return;
    const next: KioskOrderType = journey.orderType === "DINEIN" ? "TAKE_OUT" : "DINEIN";
    setSwitching(true);
    setSwitchError(null);
    startTransition(async () => {
      const result = await switchLanguage(language, next).catch(() => null);
      setSwitching(false);
      if (!result?.ok) return setSwitchError(phase);
      const { menu, kitchenNames, strings, menuEtag } = result.data;
      dispatch({ type: "switchOrderType", orderType: next, menu: readMenu(menu, kitchenNames, next), menuEtag, strings });
    });
  }

  /**
   * Takes the coupon off Go's basket first, and only then off the screen, so
   * the next totals never carry a discount the guest no longer sees. If Go
   * cannot answer, the coupon stays (the guest can tap Remover again).
   */
  async function dropCoupon() {
    const { basketId, coupon, menu, basket, orderType } = journey;
    if (basketId && coupon && menu) {
      const items = toOrderItems(menu, basket, removedNote);
      const removed = await removeCoupon({ basketId, items, code: coupon, orderType }).catch(() => null);
      if (!removed?.ok) return;
    }
    dispatch({ type: "coupon", code: null });
  }

  const otherLanguage = settings.languages.find((code) => code !== language);
  const strings = journey.strings ?? BUNDLED[language];
  const languagePill = otherLanguage ? (
    <AttractLanguagePill label={BUNDLED[language]["language.button"]} onPress={() => changeLanguage(otherLanguage)} />
  ) : null;
  const totals = currentTotals(journey);
  const couponLine = journey.coupon ? totals?.discounts?.find((d) => d.id === journey.coupon) : undefined;

  return (
    <>
      {screen()}
      {switching && <LoadingOverlay label={strings.starting} />}
      {languageError?.phase === phase && (
        <RetryNotice
          message={strings["language.error"]}
          retryLabel={strings["language.retry"]}
          onRetry={() => changeLanguage(languageError.language)}
        />
      )}
      {switchError === phase && (
        <RetryNotice message={strings["orderType.error"]} retryLabel={strings["language.retry"]} onRetry={switchOrderType} />
      )}
      <IdleGuard
        active={IDLE_PHASES.has(phase) && !(phase === "checkout" && paying)}
        timeoutMs={idleTimeoutFor(phase, settings.idleMs)}
        strings={strings}
        onTimeout={() => endJourney("IDLE_TIMEOUT")}
        onCancel={() => endJourney("CANCELLED_BY_GUEST")}
      />
      {confirmCancel && (
        <CancelDialog
          units={basketUnits(journey.basket)}
          strings={strings}
          onKeep={() => setConfirmCancel(false)}
          onConfirm={() => endJourney("CANCELLED_BY_GUEST")}
        />
      )}
      {journey.offer?.kind === "swap" && phase === "menu" && journey.menu && (
        <SwapSellSheet
          menu={journey.menu}
          productId={journey.offer.productId}
          strings={strings}
          onKeep={() => dispatch({ type: "swapDone" })}
          onSwap={(target) => {
            const offer = journey.offer;
            const line = offer?.kind === "swap" ? journey.basket.find((l) => l.guid === offer.guid) : undefined;
            if (!line) return dispatch({ type: "swapDone" });
            const swapped = swapTo(target, line);
            dispatch({ type: "swapped", line: swapped.line });
            // The target needs a choice the old product did not have: ask for it.
            if (!swapped.ready) dispatch({ type: "openItem", productId: target.id, editGuid: line.guid });
          }}
        />
      )}
      {journey.offer?.kind === "crossSell" && phase === "menu" && journey.menu && (
        <CrossSellSheet
          menu={journey.menu}
          productId={journey.offer.productId}
          strings={strings}
          onAccept={(lines) => dispatch({ type: "crossSellAccepted", lines })}
          onChoose={(product) => dispatch({ type: "openItem", productId: product.id, fromOffer: true })}
          onDismiss={() => dispatch({ type: "crossSellDismissed" })}
        />
      )}
      {couponOpen && phase === "basket" && journey.basketId && journey.menu && (
        <CouponSheet
          current={journey.coupon}
          basketId={journey.basketId}
          items={toOrderItems(journey.menu, journey.basket, removedNote)}
          language={language}
          orderType={journey.orderType}
          strings={strings}
          onClose={() => setCouponOpen(false)}
          onApplied={(code) => {
            dispatch({ type: "coupon", code });
            setCouponOpen(false);
          }}
        />
      )}
    </>
  );

  function screen() {
    const choice = (
      <OrderTypeScreen
        strings={strings}
        store={{ name: settings.brand, logo: settings.logo, tagline: settings.tagline[language] }}
        onPick={pickOrderType}
      />
    );
    switch (phase) {
      case "orderType":
        return choice;
      case "attract":
      case "starting":
        // Take-out served: the start loads under the choice the guest just made.
        if (phase === "starting" && takeOut) {
          return (
            <>
              {choice}
              <LoadingOverlay label={strings.starting} />
            </>
          );
        }
        return (
          <>
            <div
              className="relative flex flex-1 cursor-pointer flex-col"
              onClick={start}
              onKeyDown={start}
              role="button"
              tabIndex={0}
              aria-label={strings["attract.cta"]}
            >
              {attract[language]}
              {languagePill}
            </div>
            {phase === "starting" && <LoadingOverlay label={strings.starting} />}
            {phase === "attract" && <AutoRefresh everyMs={GATE_RECHECK_MS} />}
          </>
        );
      case "startFailed":
        return (
          <main className="flex flex-1 flex-col justify-end gap-[54px] bg-night px-[84px] pb-[168px] text-on-dark">
            <h1 className="font-display text-[110px] leading-[0.98] font-semibold tracking-[-0.03em] text-balance">
              {strings["startFailed.title"]}
            </h1>
            <p className="max-w-[810px] text-[43px] leading-[1.4] text-on-dark/80">{strings["startFailed.body"]}</p>
            <div className="flex gap-6">
              <button onClick={start} className="h-button flex-1 rounded-full bg-accent text-[40px] font-bold text-on-accent">
                {strings.startOver}
              </button>
              <button onClick={reset} className="h-button rounded-full px-16 text-[41.5px] font-bold text-detail-light">
                {strings["nav.home"]}
              </button>
            </div>
          </main>
        );
      case "menu":
        return (
          <MenuScreen
            brand={settings.brand}
            journey={journey}
            strings={strings}
            onPickSection={(sectionId) => dispatch({ type: "pickSection", sectionId })}
            onOpenSubsection={(sectionId) => dispatch({ type: "openSubsection", sectionId })}
            onSectionBack={() => dispatch({ type: "sectionBack" })}
            onOpenProduct={(product) => dispatch({ type: "openItem", productId: product.id })}
            onAddProduct={(product) => {
              // The + puts a product with nothing to choose straight in.
              if (product.groups.length === 0) {
                dispatch({
                  type: "addLine",
                  line: { guid: crypto.randomUUID(), productId: product.id, quantity: 1, picks: [] },
                });
              } else {
                dispatch({ type: "openItem", productId: product.id });
              }
            }}
            onOpenBasket={() => dispatch({ type: "openBasket" })}
            onCancel={askCancel}
            onSwitchOrderType={takeOut ? switchOrderType : undefined}
            scrollRef={menuScrollRef}
          />
        );
      case "item": {
        const product = journey.item && journey.menu && findProduct(journey.menu, journey.item.productId);
        if (!product) return null;
        const editGuid = journey.item?.editGuid;
        return (
          <ItemScreen
            key={`${product.id}:${editGuid ?? "new"}`}
            product={product}
            editing={journey.basket.find((line) => line.guid === editGuid) ?? null}
            strings={strings}
            backLabel={journey.item?.returnTo === "basket" ? strings["basket.title"] : strings["nav.menu"]}
            onBack={() => dispatch({ type: "closeItem" })}
            onSave={(line) => dispatch({ type: "saveItem", line })}
          />
        );
      }
      case "basket":
        return (
          <BasketScreen
            journey={journey}
            strings={strings}
            extras={
              COUPON_ON_BASKET ? (
                <CouponRow
                  code={journey.coupon}
                  title={couponLine?.name ?? null}
                  gone={!!totals && !couponLine}
                  strings={strings}
                  onOpen={() => setCouponOpen(true)}
                  onRemove={dropCoupon}
                />
              ) : undefined
            }
            onBack={() => dispatch({ type: "openMenu" })}
            onCancel={askCancel}
            onEdit={(line) => dispatch({ type: "openItem", productId: line.productId, editGuid: line.guid })}
            onQuantity={(line, quantity) => dispatch({ type: "lineQuantity", guid: line.guid, quantity })}
            onRemove={(line) => dispatch({ type: "removeLine", guid: line.guid })}
            onRetryTotals={() => setTotalsAttempt((n) => n + 1)}
            onPay={() => dispatch({ type: "openCheckout", orderKey: crypto.randomUUID() })}
            onSwitchOrderType={takeOut ? switchOrderType : undefined}
          />
        );
      case "checkout":
        return (
          <CheckoutFlow
            journey={journey}
            strings={strings}
            cardAvailable={settings.cardAvailable}
            removedNote={removedNote}
            onRepriced={(result) => dispatch({ type: "priced", key, result })}
            onPlaced={(placed) => dispatch({ type: "placed", placed })}
            onBack={() => dispatch({ type: "openBasket" })}
            onCancelOrder={askCancel}
            onBusy={setPaying}
            onDone={() => endJourney("RESET")}
          />
        );
      case "success":
        return journey.placed ? (
          <SuccessScreen
            placed={journey.placed}
            waitMinutes={settings.waitMinutes}
            invoiceNotice={settings.invoiceNotice[language]}
            strings={strings}
            onDone={reset}
          />
        ) : null;
    }
  }
}

/**
 * FR-213: the language (or, COM-204, the other order type's menu) could not be loaded;
 * the button repeats the same change.
 */
function RetryNotice({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="fixed inset-x-12 bottom-12 z-40 flex items-center justify-between gap-6 rounded-card-sm bg-ink px-[42px] py-[33px] text-[33px] font-semibold text-on-dark"
    >
      <span>{message}</span>
      <button onClick={onRetry} className="shrink-0 font-bold text-detail-light underline">
        {retryLabel}
      </button>
    </div>
  );
}

function LoadingOverlay({ label }: { label: string }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-night/70"
      role="status"
    >
      <div className="flex items-center gap-8 rounded-full bg-surface px-[60px] py-[36px] text-[41.5px] font-bold text-ink">
        <span className="size-[42px] animate-spin rounded-full border-[5px] border-line border-t-accent" />
        {label}
      </div>
    </div>
  );
}
