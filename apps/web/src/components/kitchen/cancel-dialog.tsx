"use client";

import { useEffect, useRef, useState } from "react";

import type { components } from "@/lib/core-api";

type Reason = components["schemas"]["OrderCancelRequest"]["reason"];

const REASONS: { value: Reason; label: string }[] = [
  { value: "ITEM_SOLD_OUT", label: "Acabou um item" },
  { value: "CANNOT_PREPARE", label: "Não dá para preparar" },
  { value: "OTHER", label: "Outro motivo" },
];

/** What the kitchen reads when the cancel does not go through. */
export function cancelErrorText(code: string): string {
  switch (code) {
    case "INVALID_CREDENTIALS":
    case "VALIDATION_FAILED":
      return "E-mail ou senha da dona não conferem.";
    case "INVALID_STATUS_TRANSITION":
    case "NOT_FOUND":
      return "Este pedido já saiu do quadro. Nada foi cancelado.";
    default:
      return "Não deu para cancelar agora. Verifique a conexão e tente de novo.";
  }
}

/**
 * "Cancelar pedido" (plan G-K11, decision 12): the owner confirms with the
 * back-office email and password, no PIN. The fields are not saved by the
 * browser, so the tablet never keeps the owner's password.
 */
export function CancelDialog({
  number,
  defaultReason,
  busy,
  error,
  onBack,
  onConfirm,
}: {
  number: string;
  defaultReason: Reason;
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: (input: { email: string; password: string; reason: Reason }) => void;
}) {
  const [reason, setReason] = useState<Reason>(defaultReason);
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => email.current?.focus(), []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(20,18,16,.6)] p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-title"
        autoComplete="off"
        onKeyDown={(event) => {
          // Escape closes this dialog only, not the order detail under it.
          if (event.key === "Escape") {
            event.stopPropagation();
            onBack();
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          onConfirm({
            email: String(data.get("owner-email") ?? ""),
            password: String(data.get("owner-secret") ?? ""),
            reason,
          });
        }}
        className="flex w-[660px] max-w-full animate-fade-in flex-col gap-5 rounded-3xl bg-surface p-7 text-ink"
      >
        <div className="flex flex-col gap-1.5">
          <h2 id="cancel-title" className="text-[36px] font-bold">
            Cancelar o pedido {number}?
          </h2>
          <p className="text-[22px] leading-[1.4] text-muted">
            O pedido sai do quadro e não conta no faturamento. O estorno é feito no painel do
            Mercado Pago. A dona confirma com o e-mail e a senha do painel.
          </p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[21px] font-bold">Motivo</legend>
          <div role="radiogroup" className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={reason === r.value}
                onClick={() => setReason(r.value)}
                className={`h-[60px] rounded-[14px] px-3.5 text-[22px] font-bold transition-transform active:scale-[.97] ${
                  reason === r.value ? "bg-ink text-on-dark" : "border-[3px] border-line bg-surface text-ink"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[21px] font-bold">
            E-mail da dona
            <input
              ref={email}
              name="owner-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="h-[68px] rounded-[14px] border-[3px] border-line bg-surface px-4 text-[26px] font-semibold outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[21px] font-bold">
            Senha
            <input
              name="owner-secret"
              type="password"
              autoComplete="new-password"
              required
              className="h-[68px] rounded-[14px] border-[3px] border-line bg-surface px-4 text-[26px] font-semibold outline-none focus:border-accent"
            />
          </label>
          {error && (
            <p role="alert" className="text-[22px] font-bold text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-[68px] flex-1 rounded-2xl border-[3px] border-ink bg-surface text-[27px] font-bold transition-transform active:scale-[.97]"
          >
            Voltar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-[68px] flex-[1.3_1_0] rounded-2xl bg-danger text-[26px] font-bold text-on-dark transition-transform active:scale-[.97] disabled:opacity-60"
          >
            {busy ? "Cancelando…" : "Cancelar pedido"}
          </button>
        </div>
      </form>
    </div>
  );
}
