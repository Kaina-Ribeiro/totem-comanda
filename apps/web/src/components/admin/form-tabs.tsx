"use client";

import { type ReactNode, useContext, useEffect, useRef, useState } from "react";

import { FieldErrors } from "./field";

export type FormTab = { id: string; label: string; content: ReactNode };

/**
 * The parts of one long form as tabs (COM-192, the item page): every panel
 * stays in the form, hidden, so one save sends them all. A tab whose fields
 * hold an error (a refused save, or a required field left empty) is marked
 * red and opens by itself.
 */
export function FormTabs({ label, tabs }: { label: string; tabs: FormTab[] }) {
  const [current, setCurrent] = useState(tabs[0]?.id);
  const [withErrors, setWithErrors] = useState<string[]>([]);
  const [invalid, setInvalid] = useState<string[]>([]);
  const errors = useContext(FieldErrors);
  const panels = useRef(new Map<string, HTMLElement>());
  const root = useRef<HTMLDivElement>(null);

  // "Descartar", or a submit the browser let through, ends the marks of empty required fields.
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const clear = () => setInvalid([]);
    form.addEventListener("reset", clear);
    form.addEventListener("submit", clear);
    return () => {
      form.removeEventListener("reset", clear);
      form.removeEventListener("submit", clear);
    };
  }, []);

  // After a refused save, the tabs whose fields show an error.
  useEffect(() => {
    const marked = tabs.filter((t) => panels.current.get(t.id)?.querySelector("[data-field-error]")).map((t) => t.id);
    setWithErrors(marked);
    if (marked.length) setCurrent((open) => (open && marked.includes(open) ? open : marked[0]));
    // `tabs` changes on every render of the page; the errors are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errors]);

  const tabOf = (target: EventTarget) =>
    [...panels.current].find(([, panel]) => target instanceof Node && panel.contains(target))?.[0];

  return (
    <div
      ref={root}
      className="flex flex-col gap-6"
      // A required field left empty in a hidden tab: open that tab and point at it.
      onInvalidCapture={(event) => {
        const tab = tabOf(event.target);
        if (!tab) return;
        setInvalid((list) => (list.includes(tab) ? list : [...list, tab]));
        if (tab !== current) {
          setCurrent(tab);
          const field = event.target as HTMLInputElement;
          requestAnimationFrame(() => field.reportValidity());
        }
      }}
      onInputCapture={(event) => {
        const tab = tabOf(event.target);
        if (tab && invalid.includes(tab) && (event.target as HTMLInputElement).validity?.valid) {
          setInvalid((list) => list.filter((t) => t !== tab));
        }
      }}
    >
      <div
        role="tablist"
        aria-label={label}
        className="sticky top-0 z-10 -mx-1 flex gap-1 overflow-x-auto bg-ground px-1 py-1 [scrollbar-width:none]"
      >
        {tabs.map((tab) => {
          const selected = tab.id === current;
          const error = withErrors.includes(tab.id) || invalid.includes(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setCurrent(tab.id)}
              className={`flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] px-4 text-sm font-bold transition-colors ${
                selected
                  ? error
                    ? "bg-danger text-on-dark"
                    : "bg-accent text-on-accent"
                  : error
                    ? "bg-danger-bg text-danger"
                    : "bg-surface text-ink hover:bg-hover"
              }`}
            >
              {tab.label}
              {error && (
                <>
                  <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                  <span className="sr-only">(com erro)</span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          ref={(node) => {
            if (node) panels.current.set(tab.id, node);
            else panels.current.delete(tab.id);
          }}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={tab.id !== current}
          // A field the browser points at stays clear of the sticky tab bar.
          className="flex flex-col gap-6 [&_:is(input,textarea,select)]:scroll-mt-20"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
