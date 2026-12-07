"use client";

import Link from "next/link";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";

import { inputClass } from "./ui";

// A searchable multi-pick (COM-188). Two modes:
// - form (`name`): picks are chips with "✕", posted as `name` with the form;
//   the form's "Descartar" puts back the saved ones.
// - immediate (`onPick`): one pick, saved at once by the caller; no chips.

export type PickerChoice = { value: string; label: string };

const SHOWN = 8;
const SEP = "\u0001";
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function Picker({
  label,
  choices,
  name,
  selected = [],
  onPick,
  placeholder = "Buscar…",
  emptyText = "Nada a adicionar.",
  createHref,
  createLabel = "Criar novo item",
  disabled = false,
}: {
  /** Names the search box for screen readers. */
  label: string;
  choices: PickerChoice[];
  name?: string;
  selected?: readonly string[];
  onPick?: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  createHref?: string;
  createLabel?: string;
  disabled?: boolean;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const savedKey = selected.join(SEP);
  const [chosen, setChosen] = useState<string[]>(() => (savedKey ? savedKey.split(SEP) : []));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const labelOf = useMemo(() => new Map(choices.map((c) => [c.value, c.label])), [choices]);

  const chosenKey = chosen.join(SEP);
  const last = useRef(chosenKey);
  useEffect(() => {
    // A pick or a removal tells the form it changed (the leave warning);
    // React's onChange of the form only hears input events.
    if (last.current === chosenKey) return;
    last.current = chosenKey;
    if (name) rootRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [chosenKey, name]);

  useEffect(() => {
    // Descartar (a form reset) puts the saved picks back, and is not an edit.
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const reset = () => {
      const back = savedKey ? savedKey.split(SEP) : [];
      last.current = back.join(SEP);
      setChosen(back);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [savedKey]);

  const taken = new Set(chosen);
  const term = fold(query.trim());
  const matches = choices.filter((c) => !taken.has(c.value) && fold(c.label).includes(term));
  const shown = matches.slice(0, SHOWN);

  function pick(value: string) {
    setQuery("");
    setActive(0);
    if (onPick) {
      setOpen(false);
      onPick(value);
      return;
    }
    setChosen((list) => [...list, value]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(shown.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (event.key === "Enter") {
      // Never submit the whole form from the search box.
      event.preventDefault();
      if (open && shown[active]) pick(shown[active].value);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="flex min-w-0 flex-col gap-2">
      {name &&
        chosen.map((value) => <input key={value} type="hidden" name={name} value={value} />)}
      {name && chosen.length > 0 && (
        <ul aria-label={`${label}: escolhidos`} className="flex flex-wrap gap-2">
          {chosen.map((value) => {
            const text = labelOf.get(value) ?? value;
            return (
              <li key={value} className="flex items-center gap-1 rounded-full bg-ground py-1 pr-1 pl-3 text-sm font-semibold">
                <span>{text}</span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Tirar ${text}`}
                  title={`Tirar ${text}`}
                  onClick={() => setChosen((list) => list.filter((v) => v !== value))}
                  className="flex size-6 items-center justify-center rounded-full text-muted transition-[background-color,color] hover:bg-danger-bg hover:text-danger disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 fill-none stroke-current stroke-[2.5]">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <input
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={inputClass}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="flex max-h-64 flex-col overflow-y-auto rounded-[10px] border border-line bg-surface">
          {shown.map((choice, i) => (
            <li
              key={choice.value}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(choice.value)}
              className={`cursor-pointer px-3 py-2 text-sm font-semibold ${i === active ? "bg-hover" : ""}`}
            >
              {choice.label}
            </li>
          ))}
          {matches.length > SHOWN && (
            <li className="px-3 py-2 text-xs text-muted">
              Mostrando {SHOWN} de {matches.length}. Digite mais para achar.
            </li>
          )}
          {shown.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted">{term ? `Nada com “${query.trim()}”.` : emptyText}</li>
          )}
        </ul>
      )}
      {createHref && (
        <Link href={createHref} className="text-sm font-bold text-detail-text">
          + {createLabel}
        </Link>
      )}
    </div>
  );
}
