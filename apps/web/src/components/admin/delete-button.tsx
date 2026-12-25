"use client";

import { useState } from "react";

import { deleteEntity } from "@/app/admin/(panel)/catalogue-actions";

import { ActionForm, SubmitButton } from "./form";

/**
 * "Zona de perigo" of one entity (COM-187): "Apagar" first asks, naming what
 * goes. The Core API refuses while something links it, and the owner sees
 * where it is used. `then` is where to go after.
 */
export function DeleteButton({
  kind,
  id,
  label,
  name,
  then = "",
}: {
  kind: "section" | "item" | "group" | "swapSell" | "badge" | "coupon" | "menu" | "environment";
  id: string;
  label: string;
  /** The entity's name, in the question. */
  name: string;
  then?: string;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <section
      aria-label="Zona de perigo"
      className="flex flex-col gap-3 rounded-[14px] border border-danger/40 bg-surface px-5 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-bold text-danger">Zona de perigo</h2>
          <p className="text-xs text-muted">Apagar não tem volta. Se ainda estiver em uso, o sistema avisa onde.</p>
        </div>
        {!asking && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold whitespace-nowrap text-danger transition-[transform,background-color] hover:bg-danger-bg active:scale-[.98]"
          >
            {label}
          </button>
        )}
      </div>
      {asking && (
        <ActionForm action={deleteEntity} className="flex flex-col gap-3 rounded-[10px] bg-danger-bg p-3">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="then" value={then} />
          <p role="alert" className="text-sm font-semibold text-danger">
            Apagar “{name}”? Isso não pode ser desfeito.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="danger" pendingLabel="Apagando…">
              Sim, apagar
            </SubmitButton>
            <button
              type="button"
              onClick={() => setAsking(false)}
              className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold text-ink hover:bg-hover"
            >
              Cancelar
            </button>
          </div>
        </ActionForm>
      )}
    </section>
  );
}
