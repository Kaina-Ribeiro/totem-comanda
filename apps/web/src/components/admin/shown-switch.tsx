"use client";

import { useState, useTransition } from "react";

import { setSectionShown } from "@/app/admin/(panel)/catalogue-actions";

/**
 * "No totem" on a category row (COM-192, canvas A11): saves at once; a refused
 * save turns it back and says why.
 */
export function ShownSwitch({ sectionId, name, shown }: { sectionId: string; name: string; shown: boolean }) {
  const [on, setOn] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  const [pending, startSaving] = useTransition();

  // The page re-renders with the saved value after each save.
  const [synced, setSynced] = useState(shown);
  if (synced !== shown) {
    setSynced(shown);
    setOn(shown);
  }

  function toggle() {
    const next = !on;
    setOn(next);
    setError(null);
    startSaving(async () => {
      const result = await setSectionShown(sectionId, next);
      if (result.error) {
        setOn(!next);
        setError(result.error);
      }
    });
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`Mostrar ${name} no totem`}
        disabled={pending}
        onClick={toggle}
        className="flex h-11 items-center gap-2.5 disabled:opacity-60"
      >
        <span className="hidden text-[13px] font-bold text-muted sm:inline">No totem</span>
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 shrink-0 rounded-full p-[3px] transition-colors ${on ? "justify-end bg-leaf" : "justify-start bg-line"}`}
        >
          <span className="size-[22px] rounded-full bg-surface shadow-sm" />
        </span>
      </button>
      {error && (
        <span role="alert" className="max-w-56 text-right text-xs font-bold text-danger">
          Não salvou: {error}
        </span>
      )}
    </span>
  );
}
