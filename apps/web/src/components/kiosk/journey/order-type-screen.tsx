import type { ReactNode } from "react";

import type { KioskOrderType } from "@/lib/kiosk/menu-graph";
import type { Strings } from "@/lib/kiosk/strings";

import { ArrowUpRight, Bag, ChevronLeft, Cup, Swap } from "../icons";

/**
 * "Onde você vai comer?" (COM-204), between the tap and the menu when the Core
 * API serves take-out: the layout of prototype 02-OrderType in A Casa do
 * Pastel's look. No journey has started yet, so "Início" just goes back to the
 * attract screen.
 */
export function OrderTypeScreen({
  strings,
  onPick,
  onCancel,
}: {
  strings: Strings;
  onPick: (orderType: KioskOrderType) => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-ground px-12 pt-[72px] pb-12 text-ink">
      <button
        onClick={onCancel}
        className="ml-9 flex h-[84px] shrink-0 items-center gap-3 self-start rounded-full bg-surface pr-[33px] pl-[21px] text-[33px] font-bold"
      >
        <ChevronLeft size={36} />
        {strings["nav.home"]}
      </button>
      <h1 className="mx-9 mt-[42px] font-display text-[84px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance">
        {strings["orderType.title"]}
      </h1>
      <div className="mt-[84px] flex min-h-0 flex-1 flex-col gap-6">
        <Choice
          label={strings["orderType.dineIn"]}
          icon={<Cup size={108} strokeWidth={1.7} />}
          primary
          onPress={() => onPick("DINEIN")}
        />
        <Choice
          label={strings["orderType.takeOut"]}
          icon={<Bag size={108} strokeWidth={1.7} />}
          onPress={() => onPick("TAKE_OUT")}
        />
      </div>
    </div>
  );
}

/** One half of the screen: the whole card is the button. Yellow is a fill; text on it is dark. */
function Choice({
  label,
  icon,
  primary,
  onPress,
}: {
  label: string;
  icon: ReactNode;
  primary?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      onClick={onPress}
      className={`flex min-h-0 flex-1 flex-col justify-between rounded-card p-[72px] text-left transition-transform duration-150 active:scale-[0.98] ${
        primary ? "bg-accent text-on-accent" : "bg-surface text-ink"
      }`}
    >
      <span aria-hidden className="flex items-start justify-between">
        <span className={primary ? "text-on-accent" : "text-detail"}>{icon}</span>
        <span
          className={`flex size-[96px] items-center justify-center rounded-full ${
            primary ? "bg-surface text-ink" : "bg-accent text-on-accent"
          }`}
        >
          <ArrowUpRight size={42} strokeWidth={2.6} />
        </span>
      </span>
      <span className="font-display text-[132px] leading-none font-semibold tracking-[-0.03em]">{label}</span>
    </button>
  );
}

/** "Para comer aqui" or "Para levar", as the pill says it. */
export const orderTypeLabel = (orderType: KioskOrderType, strings: Strings) =>
  orderType === "TAKE_OUT" ? strings["menu.takeOut"] : strings["menu.dineIn"];

/**
 * The pill on the menu and basket screens when take-out is served: the type
 * plus a red "⇄ trocar". One tap switches to the other type, no confirmation.
 */
export function OrderTypeSwitch({
  orderType,
  strings,
  onSwitch,
}: {
  orderType: KioskOrderType;
  strings: Strings;
  onSwitch: () => void;
}) {
  const label = orderTypeLabel(orderType, strings);
  return (
    <button
      onClick={onSwitch}
      aria-label={`${label} ${strings["menu.switchType"]}`}
      className="flex h-[72px] shrink-0 items-center gap-[18px] rounded-full bg-surface px-[27px] text-[29.5px] font-bold whitespace-nowrap"
    >
      {label}
      <span className="flex items-center gap-[6px] text-detail-text">
        <Swap size={30} strokeWidth={2.6} />
        {strings["menu.switchType"]}
      </span>
    </button>
  );
}
