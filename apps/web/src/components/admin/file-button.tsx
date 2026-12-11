"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A file field drawn as the back office's own button, in Portuguese. The bare
 * `<input type="file">` showed the browser's control, which says "Choose File /
 * No file chosen" in English and has none of the panel's look (COM-212). The
 * input stays in the form (same `name`), only visually hidden, and the button
 * opens it (a `<label>` would sit inside `Field`'s), so the form posts the file as before.
 */
export function FileButton({
  name,
  label,
  accept = "image/png,image/jpeg,image/webp",
}: {
  name: string;
  label: string;
  accept?: string;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A saved form resets its fields: drop the name of the file it just sent.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const clear = () => setChosen(null);
    form.addEventListener("reset", clear);
    return () => form.removeEventListener("reset", clear);
  }, []);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <button
        type="button"
        // Inside `Field`'s <label>, a button would take that label's whole text as its name.
        aria-label={label}
        onClick={() => input.current?.click()}
        // Filled with the panel's chip colour: on a white card a white button with a thin line
        // blends into the background.
        className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-chip pr-4 pl-3.5 text-sm font-bold whitespace-nowrap text-ink transition-[transform,background-color] duration-150 ease-out hover:bg-wheat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[.98]"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-none stroke-current stroke-2">
          <path d="M12 16V4m0 0l-4.5 4.5M12 4l4.5 4.5M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {label}
      </button>
      <input
        ref={input}
        name={name}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => setChosen(e.target.files?.[0]?.name ?? null)}
      />
      {chosen && (
        <span className="min-w-0 truncate text-sm text-muted" title={chosen}>
          {chosen}
        </span>
      )}
    </div>
  );
}
