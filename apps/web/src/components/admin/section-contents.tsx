"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";

import { saveSectionContents } from "@/app/admin/(panel)/catalogue-actions";
import type { FormState } from "@/lib/admin/form";

import { Select } from "./ui";

/** One row of a category's contents, prepared on the server. */
export type ContentRow = {
  type: string;
  id: string;
  name: string;
  kind: string;
  imageUrl: string | null;
  /** "R$ 9,50" or "a partir de R$ 7,00"; null for a subcategory. */
  price: string | null;
  unavailable: boolean;
  groups: string[];
  /** The item's page; null for a subcategory. */
  href: string | null;
};

export type ContentChoice = { value: string; label: string };

const keyOf = (r: { type: string; id: string }) => `${r.type}:${r.id}`;

type Undo = { name: string; before: string[] };

/**
 * A category's contents, saved at once (COM-187): ✕ takes a row out with
 * "Desfazer", ↑↓ move it, "Adicionar" puts one at the end. Each action sends
 * the whole list; a refused one goes back to the last saved list.
 */
export function SectionContents({
  sectionId,
  sectionName,
  rows,
  choices,
}: {
  sectionId: string;
  sectionName: string;
  rows: ContentRow[];
  choices: ContentChoice[];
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

  const known = new Map<string, ContentRow>(rows.map((r) => [keyOf(r), r]));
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
      const result = await saveSectionContents(
        sectionId,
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
    <section className="flex min-w-0 flex-col gap-2" aria-label={`Conteúdo de ${sectionName}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold text-muted">Itens e subcategorias, na ordem do totem</h3>
        <span className="text-xs text-muted">Cada mudança aqui já vale: não precisa salvar.</span>
      </div>
      {shown.length === 0 && <p className="text-sm text-muted">Vazia: o totem não mostra categoria sem itens.</p>}
      {shown.length > 0 && (
        <ol className="flex flex-col divide-y divide-line rounded-[10px] border border-line">
          {shown.map((row, i) => (
            <li key={keyOf(row)} className="flex items-center gap-3 px-2 py-2 sm:px-3">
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
              <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-wheat">
                {row.imageUrl && <Image src={row.imageUrl} alt="" fill sizes="48px" className="object-cover" />}
              </span>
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
                aria-label={`Remover ${row.name} da categoria`}
                title="Remover da categoria"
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
              “{undo.name}” saiu da categoria{pending ? "…" : "."}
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
      {free.length > 0 && (
        <Select
          key={order.join("|")}
          defaultValue=""
          disabled={pending}
          aria-label="Adicionar item ou subcategoria"
          onChange={(e) => e.target.value && save([...order, e.target.value])}
        >
          <option value="">+ Adicionar item ou subcategoria…</option>
          {free.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      )}
    </section>
  );
}

function RowBody({ row }: { row: ContentRow }) {
  const body = (
    <>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="line-clamp-2 min-w-0 font-semibold break-words">{row.name}</span>
        {row.unavailable && (
          <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[11px] font-bold text-danger">Indisponível</span>
        )}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span>{row.kind}</span>
        {row.price && <span className="font-semibold text-ink">{row.price}</span>}
        {row.groups.map((g) => (
          <span key={g} className="rounded-full bg-ground px-2 py-0.5 text-[11px] font-semibold">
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
      <span className="text-xs font-bold text-detail-text group-hover/row:underline">Editar item →</span>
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
