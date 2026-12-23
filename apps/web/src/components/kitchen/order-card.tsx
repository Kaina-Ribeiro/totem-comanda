import { columnOf, waitLabel, waitState, waitingMinutes } from "@/lib/kitchen/board";
import { kitchenLines, type KitchenOrder, orderLabel, originLabel, readyAt, takeOutLabel } from "@/lib/kitchen/order";

import { LineDetail } from "./line-detail";

const BUTTON_LABEL = { PAID: "Começar", PREPARING: "Pronto", READY: "Retirado" } as const;

/**
 * The card's state, in colour and in words (COM-178, canvas KG1): yellow while new,
 * white on time (a dark clock chip from 5 min), red when late (10 min), green when ready.
 * The band on top and the border share the colour, so a card reads from a step away.
 */
type Tone = "new" | "ok" | "warn" | "late" | "ready";
const BAND: Record<Tone, string> = {
  new: "bg-accent text-on-accent",
  ok: "bg-surface text-ink border-b-[3px] border-line",
  warn: "bg-surface text-ink border-b-[3px] border-line",
  late: "bg-danger text-on-dark",
  ready: "bg-leaf text-on-dark",
};
const BORDER: Record<Tone, string> = {
  new: "border-accent",
  ok: "border-surface",
  warn: "border-surface",
  late: "border-danger",
  ready: "border-leaf",
};
const WAIT_NAME = { ok: "no prazo", warn: "atenção", late: "atrasado" } as const;

/**
 * One order on the board: number, waiting time, lines and the next step. A
 * table order (COM-180) has a "Mesa 7" strip under the band, and a counter order
 * (COM-217) a "Balcão" one: the band has no room for it at 1280 px next to "Novo"
 * and "Atrasado, 12 min". A take-out order (contract 2.3.0) has a "PARA LEVAR"
 * strip there too, black on white, the kitchen's strongest contrast, so it gets
 * packed.
 */
export function OrderCard({
  order,
  now,
  busy,
  isNew = false,
  onOpen,
  onAdvance,
}: {
  order: KitchenOrder;
  now: number;
  busy: boolean;
  /** Arrived after the board loaded and nobody touched the screen since (G-K1). */
  isNew?: boolean;
  /** Opens the order detail (prototype K2). */
  onOpen: () => void;
  onAdvance: () => void;
}) {
  const column = columnOf(order.status) ?? "PAID";
  const origin = originLabel(order);
  const takeOut = takeOutLabel(order);
  const ready = column === "READY";
  // Ready orders count from readyAt and no longer age: the guest is the one waiting.
  const minutes = waitingMinutes(ready ? (readyAt(order) ?? order.placedAt) : order.placedAt, now);
  const state = ready ? "ok" : waitState(minutes);
  const tone: Tone = ready ? "ready" : state === "late" ? "late" : isNew ? "new" : state;
  return (
    <article
      className={`relative flex shrink-0 flex-col overflow-hidden rounded-[18px] border-[5px] bg-surface text-ink ${BORDER[tone]}`}
    >
      <button
        onClick={onOpen}
        aria-label={`Abrir ${orderLabel(order).toLowerCase()}`}
        className="flex flex-col text-left transition-opacity active:opacity-80"
      >
        <span className={`flex min-h-[68px] w-full items-center justify-between gap-2.5 px-4 py-1 ${BAND[tone]}`}>
          <span className="shrink-0 text-[60px] leading-none font-bold">{order.customerCheckNumber}</span>
          <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-2.5 gap-y-1 text-right text-[25px] leading-[1.15] font-bold">
            {isNew && !ready && (
              <span className="flex h-[38px] items-center rounded-[19px] bg-ink px-3.5 text-[22px] text-on-dark">
                Novo
              </span>
            )}
            {tone === "warn" && (
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            )}
            {/* A narrow column wraps the label, never inside "12 min" (COM-211). */}
            {ready ? (
              <span>
                Pronto há <span className="whitespace-nowrap">{minutes} min</span>
              </span>
            ) : state === "late" ? (
              <span>
                Atrasado, <span className="whitespace-nowrap">{waitLabel(minutes)}</span>
              </span>
            ) : (
              <span className="whitespace-nowrap">{waitLabel(minutes)}</span>
            )}
            {!ready && state !== "late" && <span className="sr-only">, {WAIT_NAME[state]}</span>}
          </span>
        </span>
        {origin && (
          <span className="flex h-[44px] w-full items-center bg-chip px-4 text-[28px] leading-none font-bold text-ink">
            {origin}
          </span>
        )}
        {takeOut && (
          <span className="flex h-[44px] w-full items-center bg-ink px-4 text-[28px] leading-none font-bold tracking-wide text-on-dark">
            {takeOut}
          </span>
        )}
        <span className="flex flex-col gap-2.5 px-[18px] pt-3">
          {kitchenLines(order).map((line) => (
            <span key={line.key} className="flex gap-3.5">
              <span className="min-w-[34px] shrink-0 text-[30px] leading-[1.15] font-bold">
                {line.quantity}×
              </span>{" "}
              <span className="flex flex-col gap-1.5">
                <span className="text-[30px] leading-[1.15] font-bold">{line.name}</span>
                <LineDetail line={line} />
              </span>
            </span>
          ))}
        </span>
      </button>
      <button
        onClick={onAdvance}
        disabled={busy}
        className={`m-3 h-[66px] rounded-2xl text-[28px] font-bold transition-transform active:scale-[.97] disabled:opacity-60 ${
          ready ? "border-[3px] border-ink bg-surface text-ink" : "bg-accent text-on-accent"
        }`}
      >
        {BUTTON_LABEL[column]}
      </button>
    </article>
  );
}
