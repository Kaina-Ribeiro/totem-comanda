"use client";

import { type KeyboardEvent, useState } from "react";

import { ActionForm, SubmitButton } from "@/components/admin/form";
import { Card, inputClass } from "@/components/admin/ui";
import type { FormState } from "@/lib/admin/form";
import { addRange, addTable, removeTable } from "@/lib/admin/tables";

const ADD_BUTTON =
  "h-11 shrink-0 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold whitespace-nowrap text-ink transition-[transform,background-color] hover:bg-hover active:scale-[.98]";

const LABEL = "text-sm font-semibold text-muted";

/**
 * The store's tables (COM-181): the owner adds one number or a range and removes numbers on
 * screen, then "Salvar" sends the whole list in one `PUT /v2/admin/tables`. The list lives
 * here, outside the form's state, so a refused save keeps what the owner edited (Review
 * Focus 5); a new list from the page (after a save) replaces it.
 */
export function TablesEditor({
  tables,
  action,
}: {
  tables: string[];
  action: (state: FormState, form: FormData) => Promise<FormState>;
}) {
  const [saved, setSaved] = useState(tables);
  const [list, setList] = useState(tables);
  const [single, setSingle] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);

  // The page re-renders with the saved list after a save: take it.
  if (saved.join(",") !== tables.join(",")) {
    setSaved(tables);
    setList(tables);
  }

  const changed = list.join(",") !== tables.join(",");

  function apply(result: { tables: string[] } | { error: string }, clear: () => void) {
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setError(null);
    setList(result.tables);
    clear();
  }

  const addOne = () => apply(addTable(list, single), () => setSingle(""));
  const addMany = () =>
    apply(addRange(list, from, to), () => {
      setFrom("");
      setTo("");
    });

  // Enter in an add field adds; it must never submit (save) the form.
  const onEnter = (add: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  };

  return (
    <ActionForm action={action} className="flex flex-col gap-[18px]">
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="font-display text-[22px] leading-tight font-medium tracking-[-0.01em]">
            {list.length === 1 ? "1 mesa" : `${list.length} mesas`}
          </h2>
          {changed && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-butter px-2.5 py-0.5 text-xs font-bold text-detail-text">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-detail" />
              alterações não salvas
            </span>
          )}
        </div>

        {list.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-ground/60 px-4 py-8 text-center text-sm font-semibold text-muted">
            Nenhuma mesa cadastrada.
          </p>
        ) : (
          <ul
            aria-label="Mesas cadastradas"
            className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2"
          >
            {list.map((number) => (
              <li
                key={number}
                data-table={number}
                className="flex h-12 items-center justify-between gap-1 rounded-xl border border-line bg-ground pr-1 pl-3"
              >
                <span className="flex items-baseline gap-1 overflow-hidden">
                  <span className="text-[11px] font-bold tracking-[0.04em] text-muted uppercase">
                    Mesa
                  </span>
                  <span className="font-display text-lg leading-none font-semibold text-ink">
                    {number}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remover mesa ${number}`}
                  onClick={() => {
                    setList(removeTable(list, number));
                    setError(null);
                  }}
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-danger-bg hover:text-danger active:scale-[.96]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="size-4 fill-none stroke-current stroke-2 [stroke-linecap:round]"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
                <input type="hidden" name="number" value={number} />
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-4 border-t border-line pt-4 min-[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] min-[900px]:gap-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="table-single" className={LABEL}>
              Nova mesa
            </label>
            <div className="flex gap-2">
              <input
                id="table-single"
                inputMode="numeric"
                autoComplete="off"
                placeholder="21"
                value={single}
                onChange={(event) => setSingle(event.target.value)}
                onKeyDown={onEnter(addOne)}
                className={`${inputClass} min-w-0`}
              />
              <button type="button" onClick={addOne} className={ADD_BUTTON}>
                Adicionar mesa
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={LABEL}>Várias de uma vez</span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 flex-1 basis-[220px] items-center gap-2">
                <label htmlFor="table-from" className="text-sm font-semibold text-ink">
                  De
                </label>
                <input
                  id="table-from"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="1"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  onKeyDown={onEnter(addMany)}
                  className={`${inputClass} min-w-0`}
                />
                <label htmlFor="table-to" className="text-sm font-semibold text-ink">
                  até
                </label>
                <input
                  id="table-to"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="20"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  onKeyDown={onEnter(addMany)}
                  className={`${inputClass} min-w-0`}
                />
              </div>
              <button type="button" onClick={addMany} className={ADD_BUTTON}>
                Adicionar várias
              </button>
            </div>
          </div>
        </div>
        {error && (
          <p role="alert" className="-mt-1 text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </Card>
      <div>
        <SubmitButton>Salvar</SubmitButton>
      </div>
    </ActionForm>
  );
}
