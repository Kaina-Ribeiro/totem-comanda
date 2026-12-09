"use client";

import { Fragment, useEffect, useRef, type ReactNode } from "react";

import { columnOf, waitingMinutes, waitLabel, waitState } from "@/lib/kitchen/board";
import { historyRows, timesLine } from "@/lib/kitchen/detail";
import {
  kitchenLines,
  type KitchenLine,
  type KitchenOrder,
  orderLabel,
  readyAt,
  tableLabel,
  takeOutLabel,
} from "@/lib/kitchen/order";

const STATUS_CHIP = {
  PAID: { label: "Novo", className: "bg-accent text-on-accent" },
  PREPARING: { label: "Preparando", className: "bg-chip text-ink" },
  READY: { label: "Pronto", className: "bg-leaf text-on-dark" },
} as const;

const WAIT_CHIP = {
  ok: "bg-chip text-ink",
  warn: "bg-ink text-on-dark",
  late: "bg-danger text-on-dark",
} as const;

const ADVANCE_LABEL = {
  PAID: "Começar",
  PREPARING: "Pronto",
  READY: "Retirado",
} as const;

const chip =
  "flex h-[42px] items-center self-start rounded-[21px] px-4 text-[24px] font-bold whitespace-nowrap";

/**
 * The order detail (prototype K2): a drawer over the board with every line and
 * option, the times, the status history and the order's actions.
 * `lineAction` and `secondary` are slots for "Acabou" and "Voltar uma etapa".
 */
export function OrderDrawer({
  order,
  now,
  busy,
  onClose,
  onAdvance,
  secondary,
  lineAction,
  lineExtra,
  footnote,
}: {
  order: KitchenOrder;
  now: number;
  busy: boolean;
  onClose: () => void;
  onAdvance: () => void;
  /** Left footer button, next to the main one. */
  secondary?: ReactNode;
  /** Button at the end of each item line. */
  lineAction?: (line: KitchenLine, index: number) => ReactNode;
  /** A panel under a line (the "Acabou" confirmation). */
  lineExtra?: (line: KitchenLine, index: number) => ReactNode;
  /** Under the history: the rare actions ("Cancelar pedido"). */
  footnote?: ReactNode;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const column = columnOf(order.status) ?? "PAID";
  const table = tableLabel(order);
  const takeOut = takeOutLabel(order);
  const ready = column === "READY";
  const minutes = waitingMinutes(ready ? (readyAt(order) ?? order.placedAt) : order.placedAt, now);
  const state = ready ? "ok" : waitState(minutes);
  const history = historyRows(order, now);
  const lines = kitchenLines(order);

  // Focus the close button on open and give focus back to the card on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => opener?.focus();
  }, []);

  // Escape closes.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40">
      <button
        aria-label="Fechar pedido"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-[rgba(20,18,16,.6)]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={orderLabel(order)}
        className={`absolute inset-y-0 right-0 flex w-[660px] max-w-full animate-drawer-in flex-col bg-surface text-ink ${
          state === "late" ? "border-l-8 border-danger" : ""
        }`}
      >
        <div className="flex flex-col gap-2 px-7 pt-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-[18px]">
              <span className="text-[100px] leading-[0.9] font-bold">{order.customerCheckNumber}</span>
              <span className="flex flex-col gap-2">
                {table && <span className={`${chip} bg-ink text-on-dark`}>{table}</span>}
                {takeOut && <span className={`${chip} bg-ink text-on-dark`}>{takeOut}</span>}
                {STATUS_CHIP[column] && (
                  <span className={`${chip} ${STATUS_CHIP[column].className}`}>
                    {STATUS_CHIP[column].label}
                  </span>
                )}
                <span className={`${chip} ${WAIT_CHIP[state]}`}>
                  {ready
                    ? `Pronto há ${minutes} min`
                    : state === "late"
                      ? `Atrasado, ${waitLabel(minutes)}`
                      : waitLabel(minutes)}
                </span>
              </span>
            </div>
            <button
              ref={close}
              onClick={onClose}
              aria-label="Fechar"
              className="flex size-[68px] shrink-0 items-center justify-center rounded-2xl bg-ink text-on-dark transition-transform active:scale-[.97]"
            >
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <p className="text-[22px] text-muted">{timesLine(order)}</p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-7 pt-4 pb-4">
          <section className="flex flex-col gap-1">
            <h3 className="text-[25px] font-bold text-muted">Itens</h3>
            {lines.map((line, i) => (
              <Fragment key={line.key}>
                <div
                  className={`flex min-h-[78px] items-center justify-between gap-4 py-2 ${
                    i < lines.length - 1 ? "border-b-2 border-line" : ""
                  }`}
                >
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[31px] leading-[1.15] font-bold">
                      {line.quantity}× {line.name}
                    </span>
                    {line.options.length > 0 && (
                      <span className="text-[23px] text-muted">{line.options.join(" · ")}</span>
                    )}
                    {line.note && (
                      <span className="mt-1 self-start rounded-[10px] border-2 border-danger bg-danger-bg px-3 py-0.5 text-[23px] font-bold text-detail-text">
                        Obs.: {line.note}
                      </span>
                    )}
                  </span>
                  {lineAction?.(line, i)}
                </div>
                {lineExtra?.(line, i)}
              </Fragment>
            ))}
          </section>

          <section className="flex flex-col gap-1.5">
            <h3 className="text-[25px] font-bold text-muted">Histórico</h3>
            <ol className="flex flex-col">
              {history.map((row, i) => (
                <li key={i} className="flex min-h-[44px] gap-3.5">
                  <span className="flex w-[18px] flex-col items-center">
                    <span
                      className={`mt-1 size-[18px] shrink-0 rounded-full ${row.tone === "late" ? "bg-danger" : "bg-ink"}`}
                    />
                    {i < history.length - 1 && <span className="w-[3px] grow bg-line" />}
                  </span>
                  <span className="text-[23px]">
                    <span
                      className={`font-bold ${row.tone === "late" ? "text-danger" : "text-ink"}`}
                    >
                      {row.time}
                    </span>{" "}
                    · {row.label}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          {footnote}
        </div>

        <div className="flex gap-3 border-t-2 border-line px-7 pt-3.5 pb-[22px]">
          {secondary}
          {ADVANCE_LABEL[column] && (
            <button
              onClick={onAdvance}
              disabled={busy}
              className={`h-20 flex-[1.2_1_0] rounded-2xl text-[30px] font-bold transition-transform active:scale-[.97] disabled:opacity-60 ${
                ready ? "border-[3px] border-ink bg-surface text-ink" : "bg-accent text-on-accent"
              }`}
            >
              {ADVANCE_LABEL[column]}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
