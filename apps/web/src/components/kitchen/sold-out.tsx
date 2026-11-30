"use client";

import type { KitchenLine } from "@/lib/kitchen/order";

/**
 * What "Acabou" marks: the product (`whole`) or one option of it. Both are
 * menu entities with their own `available`, so the id alone says which.
 */
export type SoldOutTarget = { id: string; name: string; whole: boolean };

/** Key of a target in the board's "marked" set: the entity id. */
export const soldOutKey = (t: { id: string }) => t.id;

/** The targets one order line offers: the product, then each chosen option once. */
export function lineTargets(line: KitchenLine): SoldOutTarget[] {
  return [
    { id: line.id, name: line.name, whole: true },
    ...line.choices.filter((c) => c.id !== line.id).map((c) => ({ id: c.id, name: c.name, whole: false })),
  ];
}

/** The line's "Acabou" button, or a quiet chip once the item is marked unavailable. */
export function SoldOutButton({ marked, onPress }: { marked: boolean; onPress: () => void }) {
  if (marked) {
    return (
      <span className="flex h-[60px] shrink-0 items-center rounded-[14px] bg-danger-bg px-4 text-[24px] font-bold text-danger">
        Indisponível
      </span>
    );
  }
  return (
    <button
      onClick={onPress}
      className="h-[60px] shrink-0 rounded-[14px] border-[3px] border-danger bg-surface px-5 text-[24px] font-bold text-danger transition-transform active:scale-[.97]"
    >
      Acabou
    </button>
  );
}

/**
 * The confirmation under the items (prototype K2): pick the item or one of its
 * options, read what happens on the kiosk, then confirm. The order already
 * placed stays open (KDS BR-027).
 */
export function SoldOutPanel({
  line,
  target,
  marked,
  busy,
  error,
  onPick,
  onCancel,
  onConfirm,
}: {
  line: KitchenLine;
  target: SoldOutTarget;
  marked: (t: SoldOutTarget) => boolean;
  busy: boolean;
  error: string | null;
  onPick: (target: SoldOutTarget) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const targets = lineTargets(line);
  const whole = target.whole;
  return (
    <div className="mt-1 flex flex-col gap-2.5 rounded-2xl border-4 border-accent bg-butter px-4 py-3">
      {targets.length > 1 && (
        <div role="radiogroup" aria-label="O que acabou" className="flex flex-wrap gap-2">
          {targets.map((t) => {
            const on = soldOutKey(t) === soldOutKey(target);
            const done = marked(t);
            return (
              <button
                key={soldOutKey(t)}
                role="radio"
                aria-checked={on}
                disabled={done}
                onClick={() => onPick(t)}
                className={`h-[56px] rounded-xl px-4 text-[22px] font-bold transition-transform active:scale-[.97] disabled:opacity-50 ${
                  on ? "bg-ink text-on-dark" : "border-[3px] border-line bg-surface text-ink"
                }`}
              >
                {t.whole ? `${t.name} inteiro` : t.name}
                {done && " · indisponível"}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-col gap-[3px]">
        <span className="text-[27px] font-bold">{target.name} acabou?</span>
        <span className="text-[22px] leading-[1.3] text-muted">
          {whole
            ? "Sai do totem até alguém liberar. Este pedido continua aberto."
            : `Sai do totem até alguém liberar. ${line.name} continua com as outras opções.`}
        </span>
        {error && (
          <span role="alert" className="text-[21px] font-bold text-danger">
            {error}
          </span>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="h-[60px] rounded-[14px] border-[3px] border-ink bg-surface px-6 text-[24px] font-bold transition-transform active:scale-[.97]"
        >
          Cancelar
        </button>
        <button
          onClick={onConfirm}
          disabled={busy || marked(target)}
          className="h-[60px] rounded-[14px] bg-danger px-7 text-[24px] font-bold text-on-dark transition-transform active:scale-[.97] disabled:opacity-60"
        >
          Acabou
        </button>
      </div>
    </div>
  );
}
