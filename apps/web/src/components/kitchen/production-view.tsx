"use client";

import { useState } from "react";

import type { KitchenOrder } from "@/lib/kitchen/order";
import { type ProductionScope, productionTotals } from "@/lib/kitchen/production";

const SCOPES: { id: ProductionScope; label: string }[] = [
  { id: "open", label: "Novos + preparando" },
  { id: "new", label: "Só novos" },
];

/** Produção (prototype K3): what to make now across the open orders. */
export function ProductionView({ orders }: { orders: KitchenOrder[] }) {
  const [scope, setScope] = useState<ProductionScope>("open");
  const totals = productionTotals(orders, scope);
  const count = totals.orders.length;
  return (
    <section aria-labelledby="production-title" className="flex min-h-0 flex-1 flex-col text-on-dark">
      <div className="flex items-center justify-between gap-6 px-6 pt-1">
        <div className="flex flex-col gap-1">
          <h2 id="production-title" className="text-[38px] font-bold">
            Para fazer agora
          </h2>
          <p className="text-[22px] text-on-dark-muted">
            {count === 0
              ? "Nenhum pedido aberto."
              : `Soma de ${count} ${count === 1 ? "pedido aberto" : "pedidos abertos"} (${totals.orders.join(", ")}). Atualiza sozinho quando chega pedido.`}
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label="Quais pedidos somar"
          className="flex shrink-0 gap-1 rounded-[20px] bg-tabs p-[5px]"
        >
          {SCOPES.map((option) => (
            <button
              key={option.id}
              role="radio"
              aria-checked={scope === option.id}
              onClick={() => setScope(option.id)}
              className={`h-[60px] rounded-[15px] px-5 text-[24px] font-bold whitespace-nowrap transition-transform active:scale-[.97] ${
                scope === option.id ? "bg-accent text-on-accent" : "text-on-dark"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-3 content-start gap-4 overflow-y-auto px-6 pt-4 pb-6">
        {totals.items.map((item) => (
          <article
            key={item.itemId}
            className="flex min-h-[180px] items-start gap-[18px] rounded-[18px] bg-surface px-[18px] py-4 text-ink"
          >
            <span className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-accent text-[66px] leading-none font-bold text-on-accent">
              {item.quantity}
            </span>
            <div className="flex min-h-[148px] grow flex-col gap-2">
              <span className="text-[31px] leading-[1.15] font-bold">{item.name}</span>
              {item.variants.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {item.variants.map((variant) => (
                    <li key={variant.key} className="flex items-center gap-2 text-[23px] text-muted">
                      <span className="flex h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-[17px] bg-wheat text-[21px] font-bold text-ink">
                        {variant.quantity}
                      </span>
                      {variant.label}
                    </li>
                  ))}
                </ul>
              )}
              <span className="mt-auto text-[22px] text-muted">
                {item.orders.length === 1 ? "Pedido" : "Pedidos"} {item.orders.join(", ")}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
