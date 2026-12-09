"use client";

import {
  createContext,
  type FormEvent,
  type ReactNode,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import type { FormState } from "@/lib/admin/form";
import { useLeaveGuard } from "@/lib/admin/leave-guard";
import { shrinkPhotos } from "@/lib/admin/photos";

import { FieldErrors } from "./field";

const NO_FIELD_ERRORS: Record<string, string> = {};

/** A list inside the form that saves at once (`LinkList`, marked `data-instant`) is not an unsaved edit. */
const isEdit = (target: EventTarget) => !(target instanceof Element && target.closest("[data-instant]"));

/** Whether the ActionForm around a SubmitButton is saving. */
const Saving = createContext(false);

/**
 * A back-office form bound to a Server Action that returns FormState: shows
 * the saved or error message under the fields. `resetOnSave` clears the form
 * after a successful create.
 *
 * It submits by itself instead of through `<form action>`, which resets the
 * fields after every action: a failed save must keep what the owner typed so
 * she can fix it (COM-138). A successful one still goes back to the saved
 * values, which the page has just re-rendered as the fields' defaults (a
 * select only through `Select`, in ui.tsx).
 *
 * A large photo is made smaller before it is sent; one that cannot be is
 * refused here, with nothing sent (COM-183).
 */
export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-5",
  resetOnSave = false,
  saveBar,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnSave?: boolean;
  /**
   * The save button's label: puts it in a bar fixed at the bottom of the
   * screen with the form's status and "Descartar", and asks before leaving
   * with unsaved edits (COM-187). Without it, the form ends with its own button.
   */
  saveBar?: string;
}) {
  const [state, formAction, sending] = useActionState(action, {});
  const [shrinking, startShrinking] = useTransition();
  const [photoError, setPhotoError] = useState<string | null>(null);
  const saving = sending || shrinking;
  const shown: FormState = photoError ? { error: photoError } : state;
  const formRef = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  useLeaveGuard(!!saveBar && dirty);

  useEffect(() => {
    if (state.saved) formRef.current?.reset();
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(event.currentTarget, submitter);
    setPhotoError(null);
    startShrinking(async () => {
      const problem = await shrinkPhotos(form);
      startTransition(() => {
        if (problem) setPhotoError(problem);
        else formAction(form);
      });
    });
  }

  return (
    <form
      ref={formRef}
      // Before hydration the plain Server Action form posts (and never puts
      // fields, a password included, in the URL); after it, `submit` takes over.
      action={formAction}
      onSubmit={submit}
      onInput={(e) => isEdit(e.target) && setDirty(true)}
      onChange={(e) => isEdit(e.target) && setDirty(true)}
      onReset={() => setDirty(false)}
      className={className}
      key={resetOnSave && state.saved ? JSON.stringify(state) : undefined}
    >
      <FieldErrors.Provider value={shown.fieldErrors ?? NO_FIELD_ERRORS}>
        <Saving value={saving}>{children}</Saving>
      </FieldErrors.Provider>
      {shown.error && (
        <div role="alert" className="flex flex-col gap-1.5 text-sm font-semibold text-danger">
          <p>{shown.error}</p>
          {shown.problems && (
            <ul className="flex list-disc flex-col gap-1 pl-5 font-medium">
              {shown.problems.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {shown.reveal && (
        <div className="flex flex-col gap-1 rounded-[10px] border border-detail bg-butter p-3">
          <span className="text-xs font-bold text-detail-text">{shown.reveal.label}</span>
          <code className="text-base font-bold break-all select-all">{shown.reveal.value}</code>
        </div>
      )}
      {shown.saved && !saveBar && (
        <p role="status" className="text-sm font-semibold text-detail-text">
          {shown.saved}
        </p>
      )}
      {saveBar && (
        <Saving value={saving}>
          <SaveBar label={saveBar} saving={saving} dirty={dirty} state={shown} />
        </Saving>
      )}
    </form>
  );
}

/** The bottom bar of a form with `saveBar`: where it stands, "Descartar", "Salvar". */
function SaveBar({ label, saving, dirty, state }: { label: string; saving: boolean; dirty: boolean; state: FormState }) {
  const [text, tone] = saving
    ? ["Salvando…", "text-muted"]
    : state.error
      ? [`Não salvou. ${state.error}`, "text-danger"]
      : dirty
        ? ["Alterações não salvas", "text-detail-text"]
        : state.saved
          ? [`✓ ${state.saved}`, "text-leaf"]
          : ["Nenhuma alteração", "text-muted"];
  return (
    <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] border border-line bg-surface px-4 py-3 shadow-[0_6px_24px_rgba(43,33,28,0.14)]">
      <p role="status" aria-live="polite" className={`min-w-0 flex-1 basis-48 text-sm font-semibold ${tone}`}>
        {text}
      </p>
      <div className="flex shrink-0 gap-2">
        <button
          type="reset"
          disabled={!dirty || saving}
          className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-bold text-ink transition-[transform,background-color,opacity] hover:bg-hover active:scale-[.98] disabled:opacity-40"
        >
          Descartar
        </button>
        <SubmitButton>{label}</SubmitButton>
      </div>
    </div>
  );
}

export function SubmitButton({
  children,
  pendingLabel = "Salvando…",
  variant = "primary",
  name,
  value,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "danger";
  name?: string;
  value?: string;
}) {
  const pending = useContext(Saving);
  const styles = {
    primary: "bg-accent text-on-accent",
    secondary: "bg-surface text-ink border border-line hover:bg-hover",
    danger: "bg-surface text-danger border border-line hover:bg-danger-bg",
  }[variant];
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`h-10 rounded-[10px] px-4 text-sm font-bold whitespace-nowrap transition-[transform,background-color,opacity] active:scale-[.98] disabled:opacity-60 ${styles}`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
