"use client";

import { createContext, type ReactNode, useContext } from "react";

/**
 * Errors of the last failed save, by field name (COM-188). `ActionForm`
 * provides them; a `Field` with a matching `name` shows its message under the input.
 */
export const FieldErrors = createContext<Record<string, string>>({});

/**
 * The last save's message for the field `name`, if it failed; `message` says
 * what it needs instead. For what `Field` cannot wrap, like a check list.
 */
export function FieldError({ name, id, message }: { name?: string; id?: string; message?: string }) {
  const errors = useContext(FieldErrors);
  const error = name ? errors[name] : undefined;
  if (!error) return null;
  return (
    <span id={id} data-field-error className="text-xs font-bold text-danger">
      {message ?? error}
    </span>
  );
}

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
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="text-sm font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
      <FieldError name={name} />
    </label>
  );
}
