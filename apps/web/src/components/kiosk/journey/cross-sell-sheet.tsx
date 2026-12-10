import { useState } from "react";

import type { BasketLine } from "@/lib/kiosk/basket";
import { canAdd, draftToLine, initialDraft, setQuantity } from "@/lib/kiosk/builder";
import { findProduct, type KioskMenu, type Product } from "@/lib/kiosk/menu-graph";
import type { Strings } from "@/lib/kiosk/strings";

import { Minus, Plus } from "../icons";
import { StepButton } from "./item-screen";
import { productPrice } from "./menu-screen";
import { Photo } from "./photo";

/**
 * "Que tal acompanhar?" after a product is added (`crossSellIds`). Not drawn
 * in the prototype: a sheet in the 09-Cpf style. A product that needs no choice
 * takes one on the first tap, then a stepper sets how many (two sodas); they go
 * in together, a line per product. One that needs a choice (a size) opens the
 * builder. "Não, obrigado" skips them for this product only. A product already
 * in the basket is offered too: taking it adds to that line.
 */
export function CrossSellSheet({
  menu,
  productId,
  strings,
  onAccept,
  onChoose,
  onDismiss,
}: {
  menu: KioskMenu;
  productId: string;
  strings: Strings;
  onAccept: (lines: BasketLine[]) => void;
  onChoose: (product: Product) => void;
  onDismiss: () => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const products = (findProduct(menu, productId)?.crossSellIds ?? [])
    .map((id) => findProduct(menu, id))
    .filter((p): p is Product => !!p && p.available);
  if (products.length === 0) return null;

  const ready = (p: Product) => canAdd(p, initialDraft(p));
  const countOf = (p: Product) => quantities[p.id] ?? 0;
  const setCount = (p: Product, n: number) => setQuantities((q) => ({ ...q, [p.id]: Math.max(0, n) }));
  // The first tap takes one; from there the stepper counts (no limit here: the Core caps the basket).
  const tap = (p: Product) => {
    if (!ready(p)) return onChoose(p);
    if (countOf(p) === 0) setCount(p, 1);
  };
  const units = products.reduce((n, p) => n + countOf(p), 0);
  const accept = () =>
    onAccept(
      products
        .filter((p) => countOf(p) > 0)
        .map((p) => draftToLine(p, setQuantity(initialDraft(p), countOf(p)), crypto.randomUUID())),
    );

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-ink/75" role="dialog" aria-modal>
      <div className="flex w-full flex-col gap-[48px] rounded-t-[60px] bg-surface px-[66px] pt-[72px] pb-12 text-ink">
        <h2 className="font-display text-[72px] leading-none font-semibold tracking-[-0.02em]">
          {strings["crossSell.title"]}
        </h2>
        <div className="grid grid-cols-2 gap-[30px]">
          {products.map((p) => {
            const n = countOf(p);
            // The stepper buttons are laid over the card, not inside it (a button cannot hold another).
            return (
              <div key={p.id} className="relative">
                <button
                  onClick={() => tap(p)}
                  aria-pressed={ready(p) ? n > 0 : undefined}
                  className={`flex size-full flex-col gap-[18px] rounded-[36px] p-[18px] text-left ${n > 0 ? "bg-wheat" : "bg-ground"}`}
                >
                  <div className="relative h-[240px] overflow-hidden rounded-[27px] bg-oat">
                    {p.picture ? (
                      <Photo picture={p.picture} variant="thumb" decorative />
                    ) : (
                      <span className="flex size-full items-center justify-center font-display text-[96px] font-semibold text-ink/25">
                        {p.name.charAt(0)}
                      </span>
                    )}
                    {n > 0 && (
                      <span className="absolute top-[18px] right-[18px] flex size-[60px] items-center justify-center rounded-full bg-accent font-display text-[33px] font-bold text-on-accent">
                        {n}
                      </span>
                    )}
                  </div>
                  <span className="px-[9px] text-[34.5px] font-bold">{p.name}</span>
                  <span className="mt-auto flex min-h-[66px] items-center justify-between px-[9px] pb-[9px] text-[33px] font-semibold text-price">
                    {n === 0 && productPrice(p, strings)}
                    {!ready(p) && <span className="text-[29.5px] font-bold text-detail-text">{strings["crossSell.choose"]}</span>}
                  </span>
                </button>
                {n > 0 && (
                  <div className="absolute right-[27px] bottom-[27px] left-[27px] flex items-center justify-between">
                    <StepButton small label={strings["item.less"]} onPress={() => setCount(p, n - 1)}>
                      <Minus size={27} />
                    </StepButton>
                    <span className="text-[38px] font-bold">{n}</span>
                    <StepButton small label={strings["item.more"]} onPress={() => setCount(p, n + 1)}>
                      <Plus size={27} />
                    </StepButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex gap-[30px]">
          <button onClick={onDismiss} className="h-[138px] flex-1 rounded-full bg-ground text-[36px] font-bold">
            {strings["crossSell.skip"]}
          </button>
          <button
            onClick={accept}
            disabled={units === 0}
            className="h-[138px] flex-1 rounded-full bg-accent text-[36px] font-bold text-on-accent disabled:opacity-50"
          >
            {units === 0 ? strings["crossSell.pick"] : strings["crossSell.add"]}
          </button>
        </div>
      </div>
    </div>
  );
}
