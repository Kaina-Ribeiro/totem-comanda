import type { KitchenLine } from "@/lib/kitchen/order";

const highlight =
  "self-start rounded-[10px] border-2 border-danger bg-danger-bg px-3 py-0.5 text-[23px] font-bold text-detail-text";

/**
 * What goes under a line's name on the card, the drawer and the collected view
 * (design 2026-12-10-com-sem-modifiers, 5.4): the choices, "Com:" with the extras,
 * "Sem:" with the ingredients taken out (in the red of "Obs.:", so it is not
 * missed), then the note. A line priced before contract 2.4.0 has no extras or
 * removals: its options and note show as before. No prices on the kitchen.
 */
export function LineDetail({ line, showNote = true }: { line: KitchenLine; showNote?: boolean }) {
  return (
    <>
      {line.options.length > 0 && <span className="text-[23px] text-muted">{line.options.join(" · ")}</span>}
      {line.extras.length > 0 && (
        <span className="text-[23px]">
          <span className="font-bold">Com:</span> {line.extras.join(", ")}
        </span>
      )}
      {line.removed.length > 0 && <span className={highlight}>Sem: {line.removed.join(", ")}</span>}
      {showNote && line.note && <span className={highlight}>Obs.: {line.note}</span>}
    </>
  );
}
