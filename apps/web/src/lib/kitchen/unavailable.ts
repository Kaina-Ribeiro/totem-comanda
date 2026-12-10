import type { components } from "@/lib/core-api";

type MenuResponse = components["schemas"]["MenuResponse"];

/**
 * What is unavailable right now, read from the active menu: the products and
 * options it sends with `available: false`, by entity id (the "Acabou" key).
 * The kitchen reads it on opening and with every slow reload, so "Indisponível"
 * survives a reload and shows what another screen turned off (COM-100). A
 * section is left out: `available: false` there means outside its hours.
 */
export function unavailableIds(menu: MenuResponse): string[] {
  return menu.entities
    .filter((e) => e.type !== "CATEGORY" && "available" in e && e.available === false)
    .map((e) => e.id);
}

/**
 * The marks to show after a read that left at `startedAt`: the Core API's list,
 * except what this tablet marked or brought back after the read left (`changes`,
 * id → when), which the answer may not have seen yet.
 */
export function mergeUnavailable(
  current: ReadonlySet<string>,
  read: readonly string[],
  changes: ReadonlyMap<string, number>,
  startedAt: number,
): Set<string> {
  const next = new Set(read);
  for (const [id, at] of changes) {
    if (at < startedAt) continue;
    if (current.has(id)) next.add(id);
    else next.delete(id);
  }
  return next;
}
