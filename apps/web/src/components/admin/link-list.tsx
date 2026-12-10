"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";

import { type LinkTarget, saveLinks } from "@/app/admin/(panel)/catalogue-actions";
import type { FormState } from "@/lib/admin/form";

import { Picker } from "./picker";

/** One row of a list, prepared on the server. */
export type ListRow = {
  type: string;
  id: string;
  name: string;
  /** What it is, under the name: "Item", "Subcategoria · 3 itens", "Obrigatório · escolher 1". */
  kind: string;
  imageUrl: string | null;
  /** "R$ 9,50" or "a partir de R$ 7,00"; null when it has no price. */
  price: string | null;
  unavailable: boolean;
  /** A red badge in place of "Indisponível": a category the kiosk leaves out ("Não aparece no totem: sem itens"). */
  warning?: string | null;
  /** Chips after the kind: an item's option groups. */
  groups: string[];
  /** Its page, or null. */
  href: string | null;
  /** The link's words under the name, as "Editar item". */
  hrefLabel?: string;
};

export type ListChoice = { value: string; label: string };

/** The words of one list: what it holds, and how a removal reads. */
export type ListText = {
  /** The list's accessible name: "Conteúdo de Pastéis". */
  label: string;
  /** Heading over the rows. */
  title: string;
  /** Shown when the list is empty. */
  empty: string;
  /** Where a removed row leaves: "da categoria" → "Remover X da categoria", "“X” saiu da categoria." */
  from: string;
  /** The search box that adds one. */
  pick: { label: string; placeholder: string; emptyText: string; createHref?: string; createLabel?: string };
};

const keyOf = (r: { type: string; id: string }) => `${r.type}:${r.id}`;

type Undo = { name: string; before: string[] };

/**
 * A list of links saved at once (COM-187, COM-192): a category's contents, a
 * menu's categories, an item's groups, a swap sell's products. ✕ takes a row
 * out with "Desfazer", ↑↓ move it, the search box puts one at the end. Each
 * action sends the whole list; a refused one goes back to the last saved list.
 * `photos` shows each row's photo; `ordered: false` leaves the arrows out.
 */
export function LinkList({
  target,
  text,
  rows,
  choices,
  photos = false,
  ordered = true,
}: {
  target: LinkTarget;
  text: ListText;
  rows: ListRow[];
  choices: ListChoice[];
  photos?: boolean;
  ordered?: boolean;
}) {
  const saved = rows.map(keyOf);
  const [order, setOrder] = useState(saved);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [state, setState] = useState<FormState>({});
  const [pending, startSaving] = useTransition();
  const savedKey = saved.join("|");

  // The page re-renders with the saved list after each save.
  const [synced, setSynced] = useState(savedKey);
  if (synced !== savedKey) {
    setSynced(savedKey);
    setOrder(saved);
  }

  const known = new Map<string, ListRow>(rows.map((r) => [keyOf(r), r]));
  const labelOf = new Map(choices.map((c) => [c.value, c.label]));
  const shown = order.map(
    (key) =>
      known.get(key) ?? {
        type: key.split(":")[0],
        id: key.slice(key.indexOf(":") + 1),
        name: labelOf.get(key) ?? key,
        kind: "",
        imageUrl: null,
        price: null,
        unavailable: false,
        groups: [],
        href: null,
      },
  );
  const free = choices.filter((c) => !order.includes(c.value));

  function save(next: string[], nextUndo: Undo | null = null) {
    const before = order;
    setOrder(next);
    setUndo(nextUndo);
    setState({});
    startSaving(async () => {
      const result = await saveLinks(
        target,
        next.map((key) => ({ type: key.split(":")[0], id: key.slice(key.indexOf(":") + 1) })),
      );
      if (result.error) {
        setOrder(before);
        setUndo(null);
      }
      setState(result);
    });
  }

  const move = (from: number, to: number) => {
    const next = [...order];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    save(next);
  };

  return (
    // `data-instant`: inside a field form (an item's groups), its search is not an unsaved edit.
    <section data-instant className="flex min-w-0 flex-col gap-2" aria-label={text.label}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold text-muted">{text.title}</h3>
        <span className="text-xs text-muted">Cada mudança aqui já vale: não precisa salvar.</span>
      </div>
      {shown.length === 0 && <p className="text-sm text-muted">{text.empty}</p>}
      {shown.length > 0 && (
        <ol className="flex flex-col divide-y divide-line rounded-[10px] border border-line">
          {shown.map((row, i) => (
            <li key={keyOf(row)} className="flex items-center gap-3 px-2 py-2 sm:px-3">
              {ordered && (
              <span className="flex shrink-0 flex-col">
                <ArrowButton
                  label={`Subir ${row.name}`}
                  disabled={pending || i === 0}
                  onClick={() => move(i, i - 1)}
                  path="M6 15l6-6 6 6"
                />
                <ArrowButton
                  label={`Descer ${row.name}`}
                  disabled={pending || i === shown.length - 1}
                  onClick={() => move(i, i + 1)}
                  path="M6 9l6 6 6-6"
                />
              </span>
              )}
              {photos && (
                <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-wheat">
                  {row.imageUrl && <Image src={row.imageUrl} alt="" fill sizes="48px" className="object-cover" />}
                </span>
              )}
              <RowBody row={row} />
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  save(
                    order.filter((k) => k !== keyOf(row)),
                    { name: row.name, before: order },
                  )
                }
                aria-label={`Remover ${row.name} ${text.from}`}
                title={`Remover ${text.from}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-[10px] text-muted transition-[background-color,color,transform] hover:bg-danger-bg hover:text-danger active:scale-[.96] disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current stroke-2">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ol>
      )}
      <div aria-live="polite" className="min-h-0">
        {undo && !state.error && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-butter px-3 py-2 text-sm font-semibold">
            <span>
              “{undo.name}” saiu {text.from}
              {pending ? "…" : "."}
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => save(undo.before)}
              className="font-bold text-detail-text underline underline-offset-2 disabled:opacity-60"
            >
              Desfazer
            </button>
          </p>
        )}
        {state.error && (
          <div role="alert" className="flex flex-col gap-1 text-sm font-semibold text-danger">
            <p>Não salvou: {state.error}</p>
            {state.problems && (
              <ul className="flex list-disc flex-col gap-1 pl-5 font-medium">
                {state.problems.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <Picker
        label={text.pick.label}
        choices={free}
        disabled={pending}
        placeholder={text.pick.placeholder}
        emptyText={text.pick.emptyText}
        onPick={(value) => save([...order, value])}
        createHref={text.pick.createHref}
        createLabel={text.pick.createLabel}
      />
    </section>
  );
}

function RowBody({ row }: { row: ListRow }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="line-clamp-2 min-w-0 font-semibold break-words">{row.name}</span>
        {(row.warning || row.unavailable) && (
          <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[11px] font-bold text-danger">
            {row.warning || "Indisponível"}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span>{row.kind}</span>
        {row.price && <span className="font-semibold text-ink">{row.price}</span>}
        {row.groups.map((g) => (
          <span key={g} className="rounded-full bg-ground px-2.5 py-1 text-[11px] font-semibold">
            {g}
          </span>
        ))}
      </span>
    </>
  );
  if (!row.href) return <span className="flex min-w-0 flex-1 flex-col gap-0.5">{body}</span>;
  return (
    <Link
      href={row.href}
      title={`Editar ${row.name}`}
      className="group/row flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg py-0.5 hover:text-detail-text"
    >
      {body}
      <span className="text-xs font-bold text-detail-text group-hover/row:underline">{row.hrefLabel ?? "Editar"} →</span>
    </Link>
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
