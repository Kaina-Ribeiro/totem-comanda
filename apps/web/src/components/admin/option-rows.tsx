"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { Item } from "@/lib/admin/catalogue-form";

import { Field } from "./field";
import { inputClass, Select, Switch } from "./ui";

// Options of a group, or sizes of a sized item (COM-188). Rows are posted as
// `opt.N.*` and read by readOptionRows: the order is the position on screen,
// which ↑↓ change, so no number to type.

// A row holds the option's id and reads the option from the props: the same
// option may come back changed (edited on its own page), and a row that kept the
// old one would save the old values over it.
type Row = { key: string; id: string | null };
type OpenableGroup = { id: string; label: string };

const reais = (value: number | null | undefined) => (value == null ? "" : value.toFixed(2).replace(".", ","));

const rowsOf = (options: Item[]): Row[] => options.map((o) => ({ key: o.id, id: o.id }));

/**
 * Inline options of a group (`mode="options"`) or sizes of a sized item
 * (`mode="sizes"`). An option is an item: the same one may sit in several
 * groups, and a change here changes it everywhere (`sharedIn` says where).
 */
export function OptionRows({
  options,
  groups,
  mode,
  sharedIn = {},
  takeOut = false,
}: {
  options: Item[];
  /** The groups an option or a size can open (`nested`), from `openableGroups`. */
  groups: OpenableGroup[];
  /** Names of the other groups that show each option, by option id. */
  sharedIn?: Record<string, string[]>;
  mode: "options" | "sizes";
  /** Sizes get a take-out price column when the Core API serves take-out (contract 2.3.0). */
  takeOut?: boolean;
}) {
  const noun = mode === "sizes" ? "tamanho" : "opção";
  const takeOutColumn = mode === "sizes" && takeOut;
  const signature = options.map((o) => o.id).join("|");
  // A save brings new options (and ids): the rows start again from them.
  const [state, setState] = useState<{ signature: string; rows: Row[]; nextKey: number }>(() => ({
    signature,
    rows: rowsOf(options),
    nextKey: 1,
  }));
  if (state.signature !== signature) {
    setState({ signature, rows: rowsOf(options), nextKey: 1 });
  }
  const { rows, nextKey } = state;
  const rootRef = useRef<HTMLDivElement>(null);

  // A move, a new row or a dropped one is an edit (COM-190): tell the form,
  // whose save bar and leave warning listen to input events. Descartar (the
  // form's reset) puts the saved rows back.
  const layout = rows.map((r) => r.key).join("|");
  const lastLayout = useRef(layout);
  useEffect(() => {
    if (lastLayout.current === layout) return;
    lastLayout.current = layout;
    rootRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [layout]);
  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const reset = () => {
      const saved = rowsOf(options);
      lastLayout.current = saved.map((r) => r.key).join("|");
      setState({ signature, rows: saved, nextKey: 1 });
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [options, signature]);

  const update = (next: Row[], key = nextKey) => setState({ signature: state.signature, rows: next, nextKey: key });
  const move = (from: number, to: number) => {
    const next = [...rows];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    update(next);
  };

  const byId = new Map(options.map((o) => [o.id, o]));

  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {rows.map(({ key, id }, i) => {
          const option = (id && byId.get(id)) || null;
          const p = `opt.${i}.`;
          const shared = option ? (sharedIn[option.id] ?? []) : [];
          const [nested = "", ...others] = option?.links.filter((l) => l.type === "MODIFIERS").map((l) => l.id) ?? [];
          const alsoOpens = others.flatMap((other) => groups.find((g) => g.id === other)?.label ?? []);
          const label = option?.name ?? `Nova ${noun}`;
          return (
            // Keyed by what the option says: an input keeps its value when only its default
            // changes, so a row whose option changed is drawn again.
            <li key={`${key}:${JSON.stringify(option)}`} className="flex gap-3 rounded-[10px] border border-line p-3">
              <input type="hidden" name={`${p}id`} value={option?.id ?? ""} />
              <input type="hidden" name={`${p}order`} value={i + 1} />
              <span className="flex shrink-0 flex-col pt-6">
                <ArrowButton
                  label={`Subir ${label}`}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                  path="M6 15l6-6 6 6"
                />
                <ArrowButton
                  label={`Descer ${label}`}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                  path="M6 9l6 6 6-6"
                />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div
                  className={`grid gap-3 ${
                    takeOutColumn
                      ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_11rem]"
                      : "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]"
                  }`}
                >
                  <Field label={option ? "Nome (PT)" : `Nova ${noun} (PT)`} name={`${p}name.pt`}>
                    <input name={`${p}name.pt`} defaultValue={option?.name} className={inputClass} />
                  </Field>
                  <Field label="Nome (EN)" name={`${p}name.en`}>
                    <input name={`${p}name.en`} defaultValue={option?.translations?.en?.name} className={inputClass} />
                  </Field>
                  <Field label="Preço (R$)" name={`${p}price`}>
                    <input
                      name={`${p}price`}
                      defaultValue={reais(option?.price)}
                      inputMode="decimal"
                      placeholder="0,00"
                      className={inputClass}
                    />
                  </Field>
                  {takeOutColumn && (
                    <Field label="Preço para levar (R$)" name={`${p}takeOutPrice`}>
                      <input
                        name={`${p}takeOutPrice`}
                        defaultValue={reais(option?.takeOutPriceOverride)}
                        inputMode="decimal"
                        className={inputClass}
                      />
                    </Field>
                  )}
                </div>
                {mode === "options" && (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(3,minmax(0,7rem))_minmax(0,1fr)]">
                    <Field label="Inicial" name={`${p}defaultQuantity`}>
                      <input name={`${p}defaultQuantity`} defaultValue={option?.defaultQuantity ?? ""} inputMode="numeric" placeholder="0" className={inputClass} />
                    </Field>
                    <Field label="Mín." name={`${p}minChoices`}>
                      <input name={`${p}minChoices`} defaultValue={option?.minChoices ?? ""} inputMode="numeric" placeholder="0" className={inputClass} />
                    </Field>
                    <Field label="Máx." name={`${p}maxChoices`}>
                      <input name={`${p}maxChoices`} defaultValue={option?.maxChoices ?? ""} inputMode="numeric" placeholder="1" className={inputClass} />
                    </Field>
                    <Field label="Abre outro grupo" className="col-span-3 sm:col-span-1">
                      <GroupSelect name={`${p}nested`} selected={nested} groups={groups} />
                    </Field>
                  </div>
                )}
                {mode === "sizes" && (
                  <Field label="Grupo deste tamanho" name={`${p}nested`}>
                    <GroupSelect name={`${p}nested`} selected={nested} groups={groups} />
                  </Field>
                )}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                  <Switch name={`${p}available`} label="Disponível" defaultChecked={option?.available ?? true} />
                  {option ? (
                    <>
                      <label className="flex items-center gap-1.5 text-sm font-semibold text-danger">
                        <input type="checkbox" name={`${p}remove`} className="size-4 accent-[#a3472f]" />
                        Tirar daqui
                      </label>
                      <Link
                        href={`/admin/itens/${encodeURIComponent(option.id)}`}
                        className="flex h-9 items-center rounded-[10px] border border-line bg-surface px-3 text-sm font-bold text-ink transition-colors hover:bg-hover"
                      >
                        Alergênicos e mais
                      </Link>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => update(rows.filter((r) => r.key !== key))}
                      className="text-sm font-bold text-danger"
                    >
                      Descartar
                    </button>
                  )}
                </div>
                {alsoOpens.length > 0 && (
                  <p className="text-xs text-muted">Também abre: {alsoOpens.join("; ")}. Isso muda na página do item.</p>
                )}
                {shared.length > 0 && (
                  <p className="text-xs text-muted">Também em: {shared.join(", ")}. O que você mudar aqui muda lá.</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div>
        <button
          type="button"
          onClick={() => update([...rows, { key: `new-${nextKey}`, id: null }], nextKey + 1)}
          className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold text-ink transition-[background-color,transform] hover:bg-hover active:scale-[.98]"
        >
          + Adicionar {noun}
        </button>
      </div>
    </div>
  );
}

/** A row without this field saves as "Nenhum", so every row that can open a group shows it. */
function GroupSelect({ name, selected, groups }: { name: string; selected: string; groups: OpenableGroup[] }) {
  return (
    <Select name={name} defaultValue={selected}>
      <option value="">Nenhum</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.label}
        </option>
      ))}
    </Select>
  );
}

function ArrowButton({
  label,
  disabled,
  onClick,
  path,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  path: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-6 w-9 items-center justify-center rounded-md text-muted transition-[background-color,color] hover:bg-hover hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-none stroke-current stroke-[2.5]">
        <path d={path} />
      </svg>
    </button>
  );
}
