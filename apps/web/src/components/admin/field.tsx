"use client";

import { createContext, type ReactNode, useContext } from "react";

/**
 * Errors of the last failed save, by field name (COM-188). `ActionForm`
 * provides them; a `Field` with a matching `name` shows its message under the input.
 */
export const FieldErrors = createContext<Record<string, string>>({});

/** A labelled input. `name` is the input's form name, so its error shows here. */
export function Field({
  label,
  hint,
  name,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  name?: string;
  children: ReactNode;
  className?: string;
}) {
  const errors = useContext(FieldErrors);
  const error = name ? errors[name] : undefined;
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="text-sm font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
      {error && (
        <span data-field-error className="text-xs font-bold text-danger">
          {error}
        </span>
      )}
    </label>
  );
}
