import { DAYS, type Hours } from "./catalogue-form";

const SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

/** "Todos os dias", "Seg a sex", or "Seg, Qua" (canvas A10). `days` are DAYS indexes, in order. */
function dayText(days: number[]): string {
  if (days.length === 7) return "Todos os dias";
  const run = days.length > 2 && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  if (run) return `${SHORT[days[0]]} a ${SHORT[days[days.length - 1]].toLowerCase()}`;
  return days.map((d) => SHORT[d]).join(", ");
}

/**
 * A menu's hours in one line (COM-192, canvas A10): days with the same window
 * together, "Seg a sex, 06:00 – 11:00 · Sáb, 07:00 – 12:00". Empty when it has none.
 */
export function hoursText(windows: Hours[]): string {
  const groups = new Map<string, number[]>();
  for (const [index, [day]] of DAYS.entries()) {
    for (const w of windows.filter((h) => h.dayOfWeek === day)) {
      const key = `${w.open.slice(0, 5)} – ${w.close.slice(0, 5)}`;
      groups.set(key, [...(groups.get(key) ?? []), index]);
    }
  }
  return [...groups].map(([time, days]) => `${dayText(days)}, ${time}`).join(" · ");
}
