import type { components } from "@/lib/core-api";
import { formatMoney } from "@/lib/format/money";

type DailyReport = components["schemas"]["DailyReport"];

/** "1 pedido", "3 pedidos". */
export const pedidos = (n: number) => (n === 1 ? "1 pedido" : `${n} pedidos`);

/**
 * The report's take-out line (contract 2.3.0): "Para levar: 3 pedidos, R$ 41,50".
 * Read only while the Core API serves take-out (`take-out` in CORE_UNSERVED).
 */
export function takeOutLine(report: Pick<DailyReport, "takeOutCount" | "takeOutRevenue">): string {
  return `Para levar: ${pedidos(report.takeOutCount)}, ${formatMoney(report.takeOutRevenue)}`;
}
