import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { formatMoney } from "@/lib/format/money";
import { basketUnits } from "@/lib/kiosk/basket";
import { priceIsFixed } from "@/lib/kiosk/display-price";
import type { Badge, Product, Section } from "@/lib/kiosk/menu-graph";
import { format, type Strings } from "@/lib/kiosk/strings";

import { ChevronLeft, ChevronRight, Close, Plus } from "../icons";
import { currentTotals, type Journey, lastTotal } from "./journey-state";
import { orderTypeLabel, OrderTypeSwitch } from "./order-type-screen";
import { Photo } from "./photo";
import { resolveTrail } from "./section-trail";

/**
 * The Core's display price, with "A partir de" only when a required choice can
 * change it (a soda whose flavours all cost R$ 7,00 shows "R$ 7,00"); without a
 * display price, the product's own price.
 */
export function productPrice(product: Product, strings: Strings): string {
  if (product.displayPrice === null) return formatMoney(product.price);
  const price = formatMoney(product.displayPrice);
  return priceIsFixed(product) ? price : format(strings["menu.from"], { price });
}

/**
 * Where the menu was scrolled, kept by the journey while the menu is closed
 * (item, basket), so coming back lands where the guest was. `path` is the
 * section path it belongs to.
 */
export type MenuScroll = { path: string; contentTop: number; railTop: number };

/**
 * Prototype 03-Menu at 1080x1920 on the v2 menu: top sections on the rail; the
 * open section's products, then a tile per subcategory, which opens it with a
 * "Voltar" back up (COM-202). All from the menu loaded at journey start
 * (changing section never calls the server). The bar's total is Go's,
 * from the last `POST /v2/totals`; it greys out while the basket is re-priced.
 */
export function MenuScreen({
  brand,
  journey,
  strings,
  onPickSection,
  onOpenSubsection,
  onSectionBack,
  onOpenProduct,
  onAddProduct,
  onOpenBasket,
  onCancel,
  onSwitchOrderType,
  scrollRef,
}: {
  brand: string;
  journey: Journey;
  strings: Strings;
  onPickSection: (sectionId: string) => void;
  /** A subcategory tile: one level down. */
  onOpenSubsection: (sectionId: string) => void;
  /** "Voltar": one level up. */
  onSectionBack: () => void;
  /** The card: opens the product's screen. */
  onOpenProduct: (product: Product) => void;
  /** The +: adds the product, or opens it when it has choices to make. */
  onAddProduct: (product: Product) => void;
  onOpenBasket: () => void;
  onCancel: () => void;
  /** The pill switches eat in / take away; absent while the Core API does not serve take-out. */
  onSwitchOrderType?: () => void;
  /** The journey's scroll memory: written on scroll, read when the menu opens again. */
  scrollRef?: RefObject<MenuScroll | null>;
}) {
  const sections = journey.menu!.sections;
  const trail = resolveTrail(journey.menu!, journey.sectionPath);
  // The rail marks the top category, also inside one of its subcategories.
  const topId = trail[0]?.id;
  const section = trail.at(-1);
  const sectionId = section?.id;
  const count = section ? countProducts(section) : 0;
  const units = basketUnits(journey.basket);
  const totals = currentTotals(journey);
  const shown = totals?.total ?? lastTotal(journey);
  const rail = useRef<HTMLElement>(null);
  const picked = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  function checkMoreBelow() {
    const el = rail.current;
    if (el) setMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 1);
  }

  // A long menu (16+ categories) runs past the screen: the rail scrolls, and
  // the picked category is always brought into view.
  useEffect(() => {
    picked.current?.scrollIntoView({ block: "nearest" });
    checkMoreBelow();
  }, [topId]);

  const path = journey.sectionPath.join("/");

  // Back from an item or the basket: the same place, set before paint so there is no flash at the top.
  useLayoutEffect(() => {
    const saved = scrollRef?.current;
    if (!saved || saved.path !== path) return;
    if (content.current) content.current.scrollTop = saved.contentTop;
    if (rail.current) rail.current.scrollTop = saved.railTop;
    // Only when the menu opens; a section change while it is open goes to the top (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function rememberScroll() {
    if (!scrollRef) return;
    scrollRef.current = { path, contentTop: content.current?.scrollTop ?? 0, railTop: rail.current?.scrollTop ?? 0 };
  }

  // Another section (a category, a tile, "Voltar") opens at its top, not where the
  // last one was scrolled. Not on mount: the menu opening again keeps its place (above).
  const shownSection = useRef(sectionId);
  useEffect(() => {
    if (shownSection.current === sectionId) return;
    shownSection.current = sectionId;
    if (content.current) content.current.scrollTop = 0;
  }, [sectionId]);

  return (
    <div className="flex h-full flex-col bg-ground text-ink">
      <header className="flex shrink-0 items-center justify-between px-12 pt-[42px] pb-[30px]">
        <div className="flex items-center gap-[30px]">
          <div className="font-display text-[45px] font-medium">{brand}</div>
          {onSwitchOrderType ? (
            <OrderTypeSwitch orderType={journey.orderType} strings={strings} onSwitch={onSwitchOrderType} />
          ) : (
            <span className="flex h-[72px] items-center rounded-full bg-surface px-[27px] text-[29.5px] font-bold">
              {orderTypeLabel(journey.orderType, strings)}
            </span>
          )}
        </div>
        <button
          onClick={onCancel}
          aria-label={strings["menu.cancel"]}
          className="flex size-[84px] items-center justify-center rounded-full bg-surface"
        >
          <Close size={36} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="relative flex w-[312px] shrink-0 flex-col">
          <nav
            ref={rail}
            onScroll={() => {
              checkMoreBelow();
              rememberScroll();
            }}
            aria-label="Categorias"
            // kiosk-rail (globals.css): an always-visible scrollbar, so guests see the rail goes on.
            className="kiosk-rail flex min-h-0 flex-1 flex-col gap-[9px] overflow-y-auto overscroll-contain pt-3 pr-[10px] pb-[30px] pl-[30px]"
          >
            {sections.map((s) => {
              const on = s.id === topId;
              return (
                <button
                  key={s.id}
                  ref={on ? picked : undefined}
                  onClick={() => onPickSection(s.id)}
                  aria-pressed={on}
                  className={`flex min-h-[108px] w-full shrink-0 items-center gap-[18px] rounded-[27px] px-[21px] py-[18px] text-left text-[29px] leading-[1.15] ${
                    on ? "bg-accent font-extrabold text-on-accent" : "font-semibold text-muted"
                  }`}
                >
                  {/* Yellow; dark on the picked category, whose button is already yellow. */}
                  <span aria-hidden className={`size-[15px] shrink-0 rounded-full ${on ? "bg-on-accent" : "bg-accent"}`} />
                  <span>{s.name}</span>
                </button>
              );
            })}
          </nav>
          {/* The rail goes on below: a fade over the next button hints at it, clear of the scrollbar. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute right-[14px] bottom-0 left-0 h-[90px] bg-linear-to-t from-ground/90 to-transparent transition-opacity ${
              moreBelow ? "opacity-100" : "opacity-0"
            }`}
          />
        </div>

        <main
          ref={content}
          onScroll={rememberScroll}
          className="flex min-w-0 flex-1 flex-col gap-9 overflow-y-auto rounded-tl-[48px] bg-surface pt-12 pr-[42px] pb-12 pl-12"
        >
          {trail.length > 1 && (
            <button
              onClick={onSectionBack}
              className="flex h-[84px] shrink-0 items-center gap-3 self-start rounded-full bg-ground pr-[33px] pl-[21px] text-[33px] font-bold"
            >
              <ChevronLeft size={36} />
              {strings["menu.back"]}
            </button>
          )}
          <div className="flex items-baseline justify-between gap-6">
            <h1 className="font-display text-[72px] font-semibold tracking-[-0.02em]">{section?.name}</h1>
            <div className="shrink-0 text-[29.5px] font-semibold text-muted">{optionsLabel(count, strings)}</div>
          </div>
          {section?.description && <p className="-mt-6 text-[33px] text-muted">{section.description}</p>}
          {!section && <p className="text-[34.5px] text-muted">{strings["menu.empty"]}</p>}
          {section && section.products.length > 0 && (
            <div className="grid grid-cols-2 gap-x-[30px] gap-y-[42px]">
              {section.products.map((product, index) => (
                <ProductCell
                  key={product.id}
                  product={product}
                  priority={index < 4}
                  strings={strings}
                  onOpen={() => onOpenProduct(product)}
                  onAdd={() => onAddProduct(product)}
                />
              ))}
            </div>
          )}
          {section && section.sections.length > 0 && (
            <SubsectionTiles sections={section.sections} strings={strings} onOpen={onOpenSubsection} />
          )}
        </main>
      </div>

      <div className="shrink-0 bg-surface px-12 pt-[30px] pb-12">
        <button
          onClick={onOpenBasket}
          disabled={units === 0}
          className="flex h-button w-full items-center justify-between rounded-full bg-accent px-[66px] text-on-accent transition-opacity disabled:opacity-60"
        >
          <span className="flex flex-col items-start gap-[3px]">
            <span className="text-[27.5px] font-semibold text-on-accent-muted">
              {units === 0
                ? strings["basketBar.empty"]
                : units === 1
                  ? strings["basketBar.item"]
                  : format(strings["basketBar.items"], { n: units })}
            </span>
            <span className="text-[45px] font-bold">{strings["basketBar.cta"]}</span>
          </span>
          {units > 0 && shown !== null && (
            <span
              className={`font-display text-[54px] font-semibold tracking-[-0.02em] transition-opacity ${
                totals ? "" : "opacity-50"
              }`}
            >
              {formatMoney(shown)}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

const countProducts = (section: Section): number =>
  section.products.length + section.sections.reduce((n, s) => n + countProducts(s), 0);

const optionsLabel = (count: number, strings: Strings) =>
  count === 1 ? strings["menu.option"] : format(strings["menu.options"], { n: count });

/** One tile per subcategory, in the product grid's shape; a tile opens its subcategory. */
function SubsectionTiles({
  sections,
  strings,
  onOpen,
}: {
  sections: Section[];
  strings: Strings;
  onOpen: (sectionId: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-x-[30px] gap-y-[42px]">
      {sections.map((sub) => (
        <SubsectionTile key={sub.id} section={sub} strings={strings} onOpen={() => onOpen(sub.id)} />
      ))}
    </div>
  );
}

/** A photo fills the tile, with the name under it; without one, the name sits inside. */
function SubsectionTile({ section, strings, onOpen }: { section: Section; strings: Strings; onOpen: () => void }) {
  const count = optionsLabel(countProducts(section), strings);
  return (
    <button
      onClick={onOpen}
      aria-label={format(strings["menu.subsection"], { name: section.name, count })}
      className="flex w-full flex-col gap-[18px] text-left"
    >
      <div className="relative flex h-[240px] w-full items-center justify-center overflow-hidden rounded-[30px] bg-image-bg">
        {section.picture ? (
          <Photo picture={section.picture} variant="thumb" decorative />
        ) : (
          <span className="px-[36px] text-center font-display text-[48px] leading-[1.1] font-semibold">{section.name}</span>
        )}
        <span className="absolute right-[18px] bottom-[18px] flex size-[66px] items-center justify-center rounded-full bg-accent text-on-accent">
          <ChevronRight size={30} strokeWidth={2.6} />
        </span>
      </div>
      <div className="flex flex-col gap-[6px]">
        {section.picture && <div className="text-[34.5px] leading-[1.2] font-bold">{section.name}</div>}
        <div className="text-[29.5px] font-semibold text-muted">{count}</div>
      </div>
    </button>
  );
}

function ProductCell({
  product,
  priority,
  strings,
  onOpen,
  onAdd,
}: {
  product: Product;
  priority?: boolean;
  strings: Strings;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const off = !product.available;
  // The card opens the product; only the + adds it. Two sibling buttons (a
  // button cannot hold another), the + laid over the card's name row.
  return (
    <div className="relative">
      <button
        onClick={onOpen}
        disabled={off}
        aria-label={off ? `${product.name}, ${strings["menu.unavailable"]}` : product.name}
        className="flex w-full flex-col gap-[18px] text-left"
      >
        <div className={`relative flex h-[240px] items-center justify-center overflow-hidden rounded-[30px] ${off ? "bg-ground" : "bg-image-bg"}`}>
          {product.picture ? (
            // The wrapper dims a sold-out photo: Photo's own opacity is its fade-in.
            <div className={`absolute inset-0 ${off ? "opacity-45 grayscale" : ""}`}>
              <Photo picture={product.picture} variant="thumb" preload={priority} />
            </div>
          ) : (
            <span className="font-display text-[96px] font-semibold text-ink/25">{product.name.charAt(0)}</span>
          )}
          {off ? (
            <span className="absolute top-[18px] left-[18px] rounded-[18px] bg-surface px-[18px] py-[9px] text-[24px] font-bold text-muted">
              {strings["menu.unavailable"]}
            </span>
          ) : (
            product.badges.length > 0 && <Badges badges={product.badges} />
          )}
        </div>
        <div className={`flex flex-col gap-[6px] ${off ? "" : "pr-[81px]"}`}>
          <div className={`text-[34.5px] leading-[1.2] font-bold ${off ? "text-muted" : ""}`}>{product.name}</div>
          <div className={`text-[33px] font-semibold ${off ? "text-muted" : "text-price"}`}>
            {off ? strings["menu.unavailable"] : productPrice(product, strings)}
          </div>
        </div>
      </button>
      {!off && (
        <button
          onClick={onAdd}
          aria-label={format(strings["menu.add"], { name: product.name })}
          className="absolute top-[258px] right-0 flex size-[66px] items-center justify-center rounded-full bg-accent text-on-accent"
        >
          <Plus size={30} strokeWidth={2.6} />
        </button>
      )}
    </div>
  );
}

export function Badges({ badges, large }: { badges: Badge[]; large?: boolean }) {
  return (
    <div className={`absolute flex flex-wrap gap-2 ${large ? "bottom-9 left-[66px]" : "top-[18px] left-[18px]"}`}>
      {badges.map((badge) => (
        <span
          key={badge.id}
          className={`font-bold ${large ? "rounded-[18px] px-[21px] py-[10px] text-[27.5px]" : "rounded-[18px] px-[18px] py-[9px] text-[24px]"}`}
          style={{ color: badge.textColour, backgroundColor: badge.backgroundColour }}
        >
          {badge.name}
        </span>
      ))}
    </div>
  );
}
