import { formatMoney } from "@/lib/format/money";
import type { LineSummary } from "@/lib/kiosk/basket";
import { format, type Strings } from "@/lib/kiosk/strings";

/**
 * Under a basket line's name: its free choices, "Sem:", and either the bill
 * (a sized item's size base row, each extra, the total of one unit) or just the
 * "Com:" rows. A non-sized item's base price sits on the line's header row.
 */
export function LineBreakdown({
  summary: { choices, removed, extras, bill },
  quantity,
  strings,
}: {
  summary: LineSummary;
  quantity: number;
  strings: Strings;
}) {
  if (!bill && choices.length === 0 && removed.length === 0 && extras.length === 0) return null;
  const total = bill?.total ?? null;
  return (
    <div className="flex flex-col text-[29.5px] leading-[1.35] text-muted tabular-nums">
      {choices.length > 0 && <p>{choices.join(", ")}</p>}
      {removed.length > 0 && (
        <p>
          <span className="font-bold">{strings["basket.without"]}</span> {removed.join(", ")}
        </p>
      )}
      {(bill || extras.length > 0) && (
        <ul className="mt-[6px] flex flex-col first:mt-0">
          {bill?.base.label && <AmountRow label={bill.base.label} amount={bill.base.amount} className="font-semibold text-ink" />}
          {bill?.charged.map((row) => (
            <AmountRow key={row.key} label={`+ ${row.label}`} amount={row.amount} className="pl-[18px]" />
          ))}
          {extras.length > 0 && <li className="font-bold">{strings["basket.with"]}</li>}
          {extras.map((row) => (
            <AmountRow key={row.key} label={`+ ${row.label}`} amount={row.amount} className="pl-[18px]" />
          ))}
          {bill && (
            <AmountRow
              label={strings[quantity > 1 ? "basket.totalEach" : "basket.totalItem"]}
              amount={total}
              className="mt-[12px] border-t-2 border-line pt-[10px] text-[33px] font-extrabold text-ink"
            />
          )}
          {bill && quantity > 1 && (
            <li className={`text-right text-[27px] transition-opacity ${total === null ? "opacity-0" : ""}`}>
              {total === null ? "—" : format(strings["basket.unit"], { n: quantity, price: formatMoney(total) })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** A name and its amount, amounts in one column on the right. */
function AmountRow({ label, amount, className }: { label: string; amount: number | null; className: string }) {
  return (
    <li className={`flex items-baseline justify-between gap-[30px] ${className}`}>
      <span>{label}</span>
      {/* Hidden until the Core prices the line, keeping its space, like the line price. */}
      <span className={`shrink-0 transition-opacity ${amount === null ? "opacity-0" : ""}`}>
        {amount === null ? "—" : formatMoney(amount)}
      </span>
    </li>
  );
}
