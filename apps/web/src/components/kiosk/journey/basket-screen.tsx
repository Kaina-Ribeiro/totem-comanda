import type { ReactNode } from "react";

import { formatMoney } from "@/lib/format/money";
import { type BasketLine, type CheckItem, extraPrice, lineUnits, pickNames } from "@/lib/kiosk/basket";
import { lineMissingChoice } from "@/lib/kiosk/menu-change";
import { findProduct, type KioskMenu, type MenuGroup, nameOf } from "@/lib/kiosk/menu-graph";
import { format, type Strings } from "@/lib/kiosk/strings";

import { ChevronLeft, Minus, Plus } from "../icons";
import {
  basketNeedsChoice,
  currentTotals,
  currentTotalsFailure,
  type Journey,
  lastLineUnits,
  lastTotal,
} from "./journey-state";
import { orderTypeLabel, OrderTypeSwitch } from "./order-type-screen";
import { Photo } from "./photo";

export { CancelDialog } from "./cancel-dialog";

/**
 * Prototype 05-Cart at 1080x1920. Lines with edit, remove and quantity; every
 * amount (line prices, discount, total) is Go's, from `POST /v2/totals` for
 * exactly this basket, and paying waits for it. A line of 2 shows "2 × R$ X".
 * After a menu change (COM-209) a message asks the guest to check their items,
 * a line that changed says "Mudou", and one short of a new required choice says
 * "Escolha: {grupo}" and holds the total and the payment until it is made.
 */
export function BasketScreen({
  journey,
  strings,
  extras,
  onBack,
  onCancel,
  onEdit,
  onQuantity,
  onRemove,
  onRetryTotals,
  onPay,
  onSwitchOrderType,
}: {
  journey: Journey;
  strings: Strings;
  /** Rows between the lines and the total: the coupon. */
  extras?: ReactNode;
  onBack: () => void;
  onCancel: () => void;
  onEdit: (line: BasketLine) => void;
  onQuantity: (line: BasketLine, quantity: number) => void;
  onRemove: (line: BasketLine) => void;
  onRetryTotals: () => void;
  onPay: () => void;
  /** The pill switches eat in / take away; absent while the Core API does not serve take-out. */
  onSwitchOrderType?: () => void;
}) {
  const menu = journey.menu!;
  // A line short of a choice is not priced (the Core would refuse it): no total, no paying.
  const waitsForChoice = basketNeedsChoice(journey);
  const totals = waitsForChoice ? null : currentTotals(journey);
  // While the menu check runs, a refusal may be an old menu's: it shows only if the menu did not change.
  const failed = waitsForChoice || journey.menuCheck ? null : currentTotalsFailure(journey);
  const stale = !totals && !failed && !waitsForChoice;
  const empty = journey.basket.length === 0;
  // While re-pricing, each line keeps the last price Go gave it (no flash); the total says it is updating.
  const units = totals
    ? lineUnits(journey.basket, totals)
    : stale || waitsForChoice
      ? lastLineUnits(journey)
      : new Map<string, CheckItem | null>();
  const shown = waitsForChoice ? null : (totals?.total ?? lastTotal(journey));
  const tags = new Map(
    journey.basket.map((line) => [line.guid, lineTag(menu, line, journey.altered.includes(line.guid), strings)]),
  );
  const changed = [...tags.values()].some((tag) => tag !== null);

  return (
    <div className="flex h-full flex-col bg-ground text-ink">
      <header className="flex shrink-0 items-center justify-between px-12 pt-[42px]">
        <button
          onClick={onBack}
          className="flex h-[84px] items-center gap-3 rounded-full bg-surface pr-[33px] pl-[21px] text-[33px] font-bold"
        >
          <ChevronLeft size={36} />
          {strings["nav.menu"]}
        </button>
        <button onClick={onCancel} className="text-[33px] font-bold text-danger">
          {strings["menu.cancel"]}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-[30px] overflow-y-auto px-12 pt-[54px] pb-6">
        <div className="flex items-baseline justify-between px-[18px]">
          <h1 className="font-display text-[84px] font-semibold tracking-[-0.03em]">{strings["basket.title"]}</h1>
          {onSwitchOrderType ? (
            <OrderTypeSwitch orderType={journey.orderType} strings={strings} onSwitch={onSwitchOrderType} />
          ) : (
            <span className="text-[33px] font-semibold text-muted">{orderTypeLabel(journey.orderType, strings)}</span>
          )}
        </div>

        {changed && (
          <p
            role="status"
            className="flex items-center gap-[24px] rounded-card-sm bg-butter px-[42px] py-[33px] text-[33px] font-semibold"
          >
            <InfoIcon />
            {strings["basket.menuChanged"]}
          </p>
        )}

        {empty ? (
          <p className="rounded-card-sm bg-surface p-12 text-[38px] text-muted">{strings["basket.empty"]}</p>
        ) : (
          <ul className="flex flex-col rounded-card-sm bg-surface px-[42px]">
            {journey.basket.map((line) => (
              <LineRow
                key={line.guid}
                line={line}
                menu={menu}
                unit={units.get(line.guid) ?? null}
                tag={tags.get(line.guid) ?? null}
                strings={strings}
                onEdit={() => onEdit(line)}
                onQuantity={(quantity) => onQuantity(line, quantity)}
                onRemove={() => onRemove(line)}
              />
            ))}
          </ul>
        )}

        {extras}

        {failed && (
          <div className="flex items-center justify-between gap-6 rounded-card-sm bg-danger/10 px-[42px] py-[33px] text-[33px] font-semibold text-danger">
            <span>{totalsErrorMessage(failed.code, failed.detail, menu, strings)}</span>
            {!["ITEM_UNAVAILABLE", "BASKET_ITEM_LIMIT_EXCEEDED"].includes(failed.code) && (
              <button onClick={onRetryTotals} className="shrink-0 underline">
                {strings["basket.retry"]}
              </button>
            )}
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-col gap-[30px] px-12 pt-6 pb-12">
        {totals && (totals.discount ?? 0) > 0 && (
          <div className="flex flex-col gap-2 px-[18px] text-[33px] text-muted">
            <div className="flex justify-between">
              <span>{strings["basket.subtotal"]}</span>
              <span>{formatMoney(totals.subTotal)}</span>
            </div>
            <div className="flex justify-between text-detail-text">
              <span>{totals.discounts?.[0]?.name ?? strings["basket.discount"]}</span>
              <span>− {formatMoney(totals.discount ?? 0)}</span>
            </div>
          </div>
        )}
        <div className="flex items-baseline justify-between px-[18px]">
          <span className="text-[38px] font-semibold text-muted">
            {stale && !empty ? strings["basket.updating"] : strings["basket.total"]}
          </span>
          <span
            className={`font-display text-[84px] font-semibold tracking-[-0.03em] transition-opacity ${stale ? "opacity-40" : ""}`}
          >
            {shown !== null ? formatMoney(shown) : "—"}
          </span>
        </div>
        <div className="flex gap-[30px]">
          {/* Back to the menu, like "Cardápio" above: the guest keeps choosing. */}
          <button onClick={onBack} className="h-button flex-1 rounded-full bg-surface text-[38px] font-bold text-ink">
            {strings["basket.more"]}
          </button>
          {/* A tap during the menu check waits for it (the reducer keeps it): a spinner says so. */}
          <button
            onClick={onPay}
            disabled={!totals || empty}
            aria-busy={!!journey.menuCheck?.payKey}
            className="flex h-button flex-1 items-center justify-center gap-[21px] rounded-full bg-accent text-[38px] font-bold text-on-accent transition-opacity disabled:opacity-50"
          >
            {journey.menuCheck?.payKey && (
              <span className="size-[36px] animate-spin rounded-full border-[5px] border-on-accent/25 border-t-on-accent" />
            )}
            {strings["basket.pay"]}
          </button>
        </div>
      </footer>
    </div>
  );
}

/** A line's tag after a menu change: the choice it now lacks first, else "Mudou"; null for neither. */
type LineTag = { kind: "choice"; label: string } | { kind: "changed"; label: string };

function lineTag(menu: KioskMenu, line: BasketLine, altered: boolean, strings: Strings): LineTag | null {
  const missing: MenuGroup | null = lineMissingChoice(menu, line);
  if (missing) return { kind: "choice", label: format(strings["basket.lineNeedsChoice"], { group: missing.name }) };
  return altered ? { kind: "changed", label: strings["basket.lineChanged"] } : null;
}

function InfoIcon() {
  return (
    <span className="flex size-[54px] shrink-0 items-center justify-center rounded-full bg-ink text-on-dark">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
        <path d="M12 11v6M12 7h.01" />
      </svg>
    </span>
  );
}

/** The basket's error line for a totals failure; Core names the unavailable id in `detail`. */
export function totalsErrorMessage(code: string, detail: string | undefined, menu: KioskMenu, strings: Strings): string {
  switch (code) {
    case "ITEM_UNAVAILABLE": {
      const name = detail ? nameOf(menu, detail) : null;
      return name ? format(strings["basket.unavailable"], { name }) : strings["basket.unavailableGeneric"];
    }
    case "BASKET_ITEM_LIMIT_EXCEEDED":
      return strings["basket.limit"];
    default:
      return strings["basket.error"];
  }
}

function LineRow({
  line,
  menu,
  unit,
  tag,
  strings,
  onEdit,
  onQuantity,
  onRemove,
}: {
  line: BasketLine;
  menu: KioskMenu;
  unit: CheckItem | null;
  tag: LineTag | null;
  strings: Strings;
  onEdit: () => void;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const product = findProduct(menu, line.productId);
  // Off the menu since it was added (a language change reloads it): the line
  // still blocks the totals, so the guest must see it to remove it.
  if (!product) return <GoneLineRow strings={strings} onRemove={onRemove} />;
  const { choices, extras, removed } = pickNames(product, line);
  const editable = product.groups.length > 0;
  const price =
    unit?.total == null
      ? null
      : line.quantity === 1
        ? formatMoney(unit.total)
        : format(strings["basket.unit"], { n: line.quantity, price: formatMoney(unit.total) });
  return (
    <li className="flex gap-[30px] border-b border-line py-[42px] last:border-0">
      <div className="relative size-[132px] shrink-0 overflow-hidden rounded-[24px] bg-wheat">
        {product.picture ? (
          <Photo picture={product.picture} variant="thumb" decorative />
        ) : (
          <span className="flex size-full items-center justify-center font-display text-[60px] font-semibold text-ink/25">
            {product.name.charAt(0)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[9px]">
        <div className="flex items-baseline justify-between gap-6">
          <span className="flex flex-wrap items-center gap-x-[18px] gap-y-[6px]">
            <span className="text-[36px] font-bold">{product.name}</span>
            {tag && (
              <span
                className={`rounded-full px-[18px] py-[3px] text-[26px] font-bold ${tag.kind === "choice" ? "bg-danger-bg text-danger" : "bg-butter text-ink"}`}
              >
                {tag.label}
              </span>
            )}
          </span>
          <span className={`shrink-0 text-[36px] font-bold transition-opacity ${price ? "" : "opacity-0"}`}>
            {price ?? "—"}
          </span>
        </div>
        {(choices.length > 0 || extras.length > 0 || removed.length > 0) && (
          <div className="flex flex-col text-[29.5px] leading-[1.35] text-muted">
            {choices.length > 0 && <span>{choices.join(", ")}</span>}
            {extras.length > 0 && (
              <>
                <span className="font-bold">{strings["basket.with"]}</span>
                {/* Name and price in two columns, so the prices line up under each other. */}
                <ul className="grid grid-cols-[auto_auto] justify-start gap-x-[30px]">
                  {extras.map((extra) => {
                    const amount = extraPrice(unit, extra.path);
                    return (
                      <li key={extra.path.join("/")} className="contents">
                        <span className="pl-[18px]">
                          + {extra.quantity > 1 ? `${extra.quantity}× ${extra.name}` : extra.name}
                        </span>
                        {/* Hidden while the Core prices the basket, keeping its space, like the line price. */}
                        <span className={`transition-opacity ${amount === null ? "opacity-0" : ""}`}>
                          {amount === null ? "—" : formatMoney(amount)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {removed.length > 0 && (
              <>
                <span className="font-bold">{strings["basket.without"]}</span>
                <ul>
                  {removed.map((name) => (
                    <li key={name} className="pl-[18px]">
                      - {name}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <div className="mt-[9px] flex items-center justify-between">
          <div className="flex gap-[30px] text-[29.5px] font-bold">
            {editable && (
              <button onClick={onEdit} className="-my-[20px] py-[20px] text-detail-text">
                {strings["basket.edit"]}
              </button>
            )}
            <button onClick={onRemove} className="-my-[20px] py-[20px] text-muted">
              {strings["basket.remove"]}
            </button>
          </div>
          <div className="flex items-center gap-[9px] rounded-full border-[4.5px] border-ground p-[6px]">
            <button
              onClick={() => onQuantity(line.quantity - 1)}
              disabled={line.quantity <= 1}
              aria-label={strings["item.less"]}
              className="flex size-[66px] items-center justify-center rounded-full bg-ground disabled:opacity-40"
            >
              <Minus size={27} />
            </button>
            <span className="w-[54px] text-center text-[34.5px] font-bold">{line.quantity}</span>
            <button
              onClick={() => onQuantity(line.quantity + 1)}
              aria-label={strings["item.more"]}
              className="flex size-[66px] items-center justify-center rounded-full bg-ground"
            >
              <Plus size={27} />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

/** A basket line whose product is no longer on the menu: no price or options, only Remove. */
function GoneLineRow({ strings, onRemove }: { strings: Strings; onRemove: () => void }) {
  return (
    <li className="flex gap-[30px] border-b border-line py-[42px] last:border-0">
      <span className="flex size-[132px] shrink-0 items-center justify-center rounded-[24px] bg-wheat font-display text-[60px] font-semibold text-ink/25">
        ?
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-[9px]">
        <span className="text-[36px] font-bold">{strings["basket.goneLine"]}</span>
        <span className="text-[29.5px] text-muted">{strings["basket.goneLineBody"]}</span>
        <div className="mt-[9px] flex text-[29.5px] font-bold">
          <button onClick={onRemove} className="-my-[20px] py-[20px] text-detail-text">
            {strings["basket.remove"]}
          </button>
        </div>
      </div>
    </li>
  );
}
