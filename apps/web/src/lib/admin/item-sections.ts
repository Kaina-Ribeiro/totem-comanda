import { type Section, withContents } from "./catalogue-form";

// The categories an item is in (COM-188): read from the sections' contents, and
// the sections that change when the item is put in or taken out of them.

const contentsOf = (section: Section) => section.links.filter((l) => l.type !== "IMAGE");

type ItemRef = { id: string; type: string };

/** The item's own link: a subcategory with the same id is not it (COM-190). */
const isItem = (item: ItemRef) => (l: { id: string; type: string }) => l.id === item.id && l.type === item.type;

/** Ids of the sections that show this item. */
export function sectionIdsOf(sections: Section[], item: ItemRef): string[] {
  return sections.filter((s) => contentsOf(s).some(isItem(item))).map((s) => s.id);
}

/**
 * The sections whose contents change so that the item is in `wanted` and in
 * no other way: each with its current form (`before`) and the form to save
 * (`after`). A section that already has the right state is not in the list.
 */
export function sectionChanges(
  sections: Section[],
  item: ItemRef,
  wanted: ReadonlySet<string>,
): Array<{ before: Section; after: Section }> {
  const changes: Array<{ before: Section; after: Section }> = [];
  for (const section of sections) {
    const has = contentsOf(section).some(isItem(item));
    if (has === wanted.has(section.id)) continue;
    const contents = wanted.has(section.id)
      ? [...contentsOf(section), { type: item.type, id: item.id }]
      : contentsOf(section).filter((l) => !isItem(item)(l));
    changes.push({ before: section, after: withContents(section, contents) });
  }
  return changes;
}

type Linker = { id: string; type: string; name: string; links: Array<{ type: string; id: string }> };

/** One place that shows an item, as a badge that links to it. */
export type Place = { key: string; label: string; href: string };

const LABEL: Record<string, string> = {
  CATEGORY: "Categoria",
  SIZED_ITEM: "Tamanho de",
  MODIFIERS: "Grupo",
  COMBO_MAIN: "Grupo",
  COMBO_SIDE: "Grupo",
  SWAP_SELL: "Oferta de troca",
};

/**
 * Everywhere the item shows (COM-191): categories, groups, the sized item it
 * is a size of, and swap sells, matched by id and type. Empty means "Nenhum lugar".
 */
export function placesOf(
  catalogue: { sections: Linker[]; items: Linker[]; groups: Linker[]; swapSells: Linker[] },
  item: ItemRef,
): Place[] {
  const href = (e: Linker) => {
    const id = encodeURIComponent(e.id);
    if (e.type === "CATEGORY") return `/admin/categorias?abrir=${id}#${id}`;
    if (e.type === "SWAP_SELL") return "/admin/selos";
    if (e.type === "MODIFIERS" || e.type === "COMBO_MAIN" || e.type === "COMBO_SIDE") return `/admin/grupos/${id}`;
    return `/admin/itens/${id}`;
  };
  return [...catalogue.sections, ...catalogue.groups, ...catalogue.items, ...catalogue.swapSells]
    .filter((e) => e.links.some(isItem(item)))
    .map((e) => ({ key: `${e.type}:${e.id}`, label: `${LABEL[e.type] ?? "Item"} · ${e.name}`, href: href(e) }));
}
