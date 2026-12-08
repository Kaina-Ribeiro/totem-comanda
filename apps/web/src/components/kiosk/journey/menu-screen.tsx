import { useEffect, useRef, useState } from "react";

import { formatMoney } from "@/lib/format/money";
import { basketUnits } from "@/lib/kiosk/basket";
import type { Badge, Product, Section } from "@/lib/kiosk/menu-graph";
import { format, type Strings } from "@/lib/kiosk/strings";

import { Close, Plus } from "../icons";
import { currentTotals, type Journey, lastTotal } from "./journey-state";
import { Photo } from "./photo";

/** Pastel tints the prototype rotates through the categories (03-Menu). */
const TINTS = ["bg-butter", "bg-wheat", "bg-sage", "bg-oat"];

/** "A partir de R$ X" when Go sent a display price, else the product's own price. */
export function productPrice(product: Product, strings: Strings): string {
  return product.displayPrice !== null
    ? format(strings["menu.from"], { price: formatMoney(product.displayPrice) })
    : formatMoney(product.price);
}

/**
 * Prototype 03-Menu at 1080x1920 on the v2 menu: top sections on the rail,
 * products and sub-sections in the grid, all from the menu loaded at journey
 * start (changing section never calls the server). The bar's total is Go's,
 * from the last `POST /v2/totals`; it greys out while the basket is re-priced.
 */
export function MenuScreen({
  brand,
  journey,
  strings,
  onPickSection,
  onOpenProduct,
  onAddProduct,
  onOpenBasket,
  onCancel,
}: {
  brand: string;
  journey: Journey;
  strings: Strings;
  onPickSection: (sectionId: string) => void;
  /** The card: opens the product's screen. */
  onOpenProduct: (product: Product) => void;
  /** The +: adds the product, or opens it when it has choices to make. */
  onAddProduct: (product: Product) => void;
  onOpenBasket: () => void;
  onCancel: () => void;
}) {
  const sections = journey.menu!.sections;
  const sectionIndex = Math.max(
    0,
    sections.findIndex((s) => s.id === journey.sectionId),
  );
  const section = sections[sectionIndex];
  const tint = TINTS[sectionIndex % TINTS.length];
  const count = section ? countProducts(section) : 0;
  const units = basketUnits(journey.basket);
  const totals = currentTotals(journey);
  const shown = totals?.total ?? lastTotal(journey);
  const rail = useRef<HTMLElement>(null);
  const picked = useRef<HTMLButtonElement>(null);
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
  }, [sectionIndex]);

  return (
    <div className="flex h-full flex-col bg-ground text-ink">
      <header className="flex shrink-0 items-center justify-between px-12 pt-[42px] pb-[30px]">
        <div className="flex items-center gap-[30px]">
          <div className="font-display text-[45px] font-medium">{brand}</div>
          <span className="flex h-[72px] items-center rounded-full bg-surface px-[27px] text-[29.5px] font-bold">
            {strings["menu.dineIn"]}
          </span>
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
            onScroll={checkMoreBelow}
            aria-label="Categorias"
            className="flex min-h-0 flex-1 flex-col gap-[9px] overflow-y-auto overscroll-contain pt-3 pr-[18px] pb-[30px] pl-[30px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {sections.map((s, index) => {
              const on = index === sectionIndex;
              const sTint = TINTS[index % TINTS.length];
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
                  <span className={`size-[15px] shrink-0 rounded-full ${sTint} shadow-[inset_0_0_0_1.5px_rgba(43,33,28,0.15)]`} />
                  <span>{s.name}</span>
                </button>
              );
            })}
          </nav>
          {/* The rail goes on below: a fade over the next button hints at it. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-[90px] bg-linear-to-t from-ground/90 to-transparent transition-opacity ${
              moreBelow ? "opacity-100" : "opacity-0"
            }`}
          />
        </div>

        <main className="flex min-w-0 flex-1 flex-col gap-9 overflow-y-auto rounded-tl-[48px] bg-surface pt-12 pr-[42px] pb-12 pl-12">
          <div className="flex items-baseline justify-between gap-6">
            <h1 className="font-display text-[72px] font-semibold tracking-[-0.02em]">{section?.name}</h1>
            <div className="shrink-0 text-[29.5px] font-semibold text-muted">
              {count === 1 ? strings["menu.option"] : format(strings["menu.options"], { n: count })}
            </div>
          </div>
          {section?.description && <p className="-mt-6 text-[33px] text-muted">{section.description}</p>}
          {!section && <p className="text-[34.5px] text-muted">{strings["menu.empty"]}</p>}
          {section && (
            <SectionGrid
              section={section}
              tint={tint}
              strings={strings}
              onOpenProduct={onOpenProduct}
              onAddProduct={onAddProduct}
              first
            />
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

/** A section's own products, then each sub-section under its heading. */
function SectionGrid({
  section,
  tint,
  strings,
  onOpenProduct,
  onAddProduct,
  first,
}: {
  section: Section;
  tint: string;
  strings: Strings;
  onOpenProduct: (product: Product) => void;
  onAddProduct: (product: Product) => void;
  first?: boolean;
}) {
  return (
    <>
      {!first && (
        <h2 className="mt-3 font-display text-[48px] font-semibold tracking-[-0.02em]">{section.name}</h2>
      )}
      {section.products.length > 0 && (
        <div className="grid grid-cols-2 gap-x-[30px] gap-y-[42px]">
          {section.products.map((product, index) => (
            <ProductCell
              key={product.id}
              product={product}
              tint={tint}
              priority={first && index < 4}
              strings={strings}
              onOpen={() => onOpenProduct(product)}
              onAdd={() => onAddProduct(product)}
            />
          ))}
        </div>
      )}
      {section.sections.map((sub) => (
        <SectionGrid
          key={sub.id}
          section={sub}
          tint={tint}
          strings={strings}
          onOpenProduct={onOpenProduct}
          onAddProduct={onAddProduct}
        />
      ))}
    </>
  );
}

function ProductCell({
  product,
  tint,
  priority,
  strings,
  onOpen,
  onAdd,
}: {
  product: Product;
  tint: string;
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
        <div className={`relative flex h-[240px] items-center justify-center overflow-hidden rounded-[30px] ${off ? "bg-ground" : tint}`}>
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
