// The item list's search and filter (COM-188). The page reads them from the URL
// (`q`, `filtro`), so a filtered list can be bookmarked and the back button works.

export const ITEM_FILTERS = [
  ["todos", "Todos"],
  ["indisponiveis", "Indisponíveis"],
  ["sem-categoria", "Sem categoria"],
] as const;

export type ItemFilter = (typeof ITEM_FILTERS)[number][0];

/** The filter named in the URL; anything else is "Todos". */
export function itemFilter(value: string | undefined): ItemFilter {
  return ITEM_FILTERS.some(([v]) => v === value) ? (value as ItemFilter) : "todos";
}

/** Lower case and no accents, so "pão" finds "PAO" and "pao". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Whether an item is listed: its name has the search, and it is in the filter. */
export function matchesItem(
  item: { name: string; available: boolean },
  { query, filter, inCategory }: { query: string; filter: ItemFilter; inCategory: boolean },
): boolean {
  if (query && !fold(item.name).includes(fold(query))) return false;
  if (filter === "indisponiveis") return !item.available;
  if (filter === "sem-categoria") return !inCategory;
  return true;
}
