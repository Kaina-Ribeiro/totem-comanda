"use client";

import { useEffect } from "react";

// Unsaved changes (COM-187): while a form with a save bar has edits, leaving
// asks first, through an in-app link (capture phase, before Next's Link) or by
// closing the tab. A hidden page (cacheComponents) runs no effects, so it
// does not keep asking.

export const LEAVE_MESSAGE = "Você tem alterações não salvas. Sair sem salvar?";

const dirty = new Set<symbol>();
let installed = false;

function onClick(event: MouseEvent) {
  if (!dirty.size || event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!link || link.getAttribute("target") === "_blank" || link.hasAttribute("download")) return;
  if (link.getAttribute("href")?.startsWith("#")) return;
  if (window.confirm(LEAVE_MESSAGE)) {
    dirty.clear();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.size) return;
  event.preventDefault();
  event.returnValue = "";
}

/** Asks before leaving the page while `on` (a form has unsaved edits). */
export function useLeaveGuard(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (!installed) {
      document.addEventListener("click", onClick, true);
      window.addEventListener("beforeunload", onBeforeUnload);
      installed = true;
    }
    const token = Symbol("unsaved form");
    dirty.add(token);
    return () => void dirty.delete(token);
  }, [on]);
}
