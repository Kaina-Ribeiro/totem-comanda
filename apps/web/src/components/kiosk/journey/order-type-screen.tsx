import Image from "next/image";
import type { ReactNode } from "react";

import type { KioskOrderType } from "@/lib/kiosk/menu-graph";
import type { Strings } from "@/lib/kiosk/strings";

import { Bag, Cup, Swap } from "../icons";

/** Who the guest is ordering from: the header of the order-type screen. */
export type StoreHeader = {
  name: string;
  logo: string | null;
  /** The opening screen's subtitle, in the guest's language. */
  tagline: string;
};

/**
 * "Como você quer seu pedido hoje?" (COM-204, layout of COM-214), between the tap
 * and the menu when the Core API serves take-out. There is no way back on screen:
 * the idle guard takes an abandoned choice to the attract screen.
 */
export function OrderTypeScreen({
  strings,
  store,
  onPick,
}: {
  strings: Strings;
  store: StoreHeader;
  onPick: (orderType: KioskOrderType) => void;
}) {
  return (
    <div className="flex h-full flex-col bg-ground text-ink">
      <header className="flex shrink-0 flex-col items-center gap-[6px] px-[84px] pt-[150px] text-center">
        {store.logo ? (
          <div className="relative h-[108px] w-[360px]">
            <Image src={store.logo} alt={store.name} fill sizes="360px" className="object-contain" />
          </div>
        ) : (
          <p className="font-display text-[72px] leading-none font-semibold tracking-[-0.02em]">{store.name}</p>
        )}
        <p className="text-[32px] font-semibold text-muted">{store.tagline}</p>
        <span aria-hidden className="mt-[22px] h-[12px] w-[120px] rounded-full bg-accent" />
      </header>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-[96px] px-[84px] pb-[120px]">
        <h1 className="text-center font-display text-[56px] leading-[1.15] font-semibold tracking-[-0.01em] text-balance">
          {strings["orderType.title"]}
        </h1>
        <div className="flex gap-[80px]">
          <Choice
            label={strings["orderType.dineIn"]}
            icon={<Cup size={170} strokeWidth={1.6} />}
            onPress={() => onPick("DINEIN")}
          />
          <Choice
            label={strings["orderType.takeOut"]}
            icon={<Bag size={170} strokeWidth={1.6} />}
            onPress={() => onPick("TAKE_OUT")}
          />
        </div>
      </div>
    </div>
  );
}

/** One of the two cards side by side: the whole card is the button. */
function Choice({ label, icon, onPress }: { label: string; icon: ReactNode; onPress: () => void }) {
  return (
    <button
      onClick={onPress}
      className="flex flex-1 flex-col items-center gap-[36px] rounded-[40px] bg-surface pt-[56px] pb-[52px] shadow-[0_14px_40px_rgb(0_0_0/10%)] transition-transform duration-150 active:scale-[0.98]"
    >
      <span aria-hidden className="flex size-[280px] items-center justify-center rounded-full bg-wheat text-detail">
        {icon}
      </span>
      <span className="font-display text-[44px] font-extrabold">{label}</span>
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
