import type { ListRow } from "@/components/admin/link-list";
import { formatMoney } from "@/lib/format/money";

import type { Catalogue } from "./catalogue";
import { type Link, type Section, TYPE_LABEL } from "./catalogue-form";

// The rows of the lists that save at once (COM-187, COM-192), built on the
// server from the catalogue: what the owner checks at a glance, and where each
// row leads.

type Rows = Pick<Catalogue, "sections" | "items" | "groups" | "swapSells" | "images">;

const imageOf = (links: Link[]) => links.find((l) => l.type === "IMAGE")?.id ?? null;

function photoOf(catalogue: Rows, links: Link[]): string | null {
  const id = imageOf(links);
  return (id && catalogue.images.find((i) => i.id === id)?.url) || null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A category's own page; `cardapio` keeps the menu it was opened from, for the breadcrumb. */
export function categoryHref(sectionId: string, from: { menuId?: string } = {}) {
  const query = from.menuId ? `?cardapio=${encodeURIComponent(from.menuId)}` : "";
  return `/admin/categorias/${encodeURIComponent(sectionId)}${query}`;
}

/** An item's page; `categoria` (and `cardapio`) keep where it was opened from, for the breadcrumb. */
export function itemHref(itemId: string, from: { sectionId?: string; menuId?: string } = {}) {
  const params = new URLSearchParams();
  if (from.sectionId) params.set("categoria", from.sectionId);
  if (from.menuId) params.set("cardapio", from.menuId);
  const query = params.toString();
  return `/admin/itens/${encodeURIComponent(itemId)}${query ? `?${query}` : ""}`;
}

/**
 * How many products a category holds and how many can be sold now:
 * "6 itens · todos disponíveis", "3 itens · 1 de 3 disponível", "Vazia".
 */
export function categoryCount(catalogue: Pick<Catalogue, "items">, section: Section): string {
  const ids = section.links.filter((l) => l.type !== "IMAGE" && l.type !== "CATEGORY").map((l) => `${l.type}:${l.id}`);
  const products = catalogue.items.filter((i) => ids.includes(`${i.type}:${i.id}`));
  const subsections = section.links.filter((l) => l.type === "CATEGORY").length;
  const parts: string[] = [];
  if (products.length) {
    const available = products.filter((i) => i.available !== false).length;
    const status =
      available === products.length
        ? "todos disponíveis"
        : available === 0
          ? "todos esgotados"
          : `${available} de ${products.length} ${available === 1 ? "disponível" : "disponíveis"}`;
    parts.push(plural(products.length, "item", "itens"), status);
  }
  if (subsections) parts.push(plural(subsections, "subcategoria", "subcategorias"));
  return parts.length ? parts.join(" · ") : "Vazia";
}

/**
 * Why the kiosk leaves a category out, as its badge: hidden ("Mostrar no totem"
 * off), or nothing to show (no product, and no subcategory that shows). A
 * product sold out still shows, greyed out, so it does not count here. Mirrors
 * the kiosk's `readSection` (`lib/kiosk/menu-graph.ts`); hours are left out,
 * because outside them it comes back by itself.
 */
export function kioskGap(catalogue: Pick<Catalogue, "sections" | "items">, section: Section): string | null {
  if (section.available === false) return "Não aparece no totem: desligada";
  const sections = new Map(catalogue.sections.map((s) => [s.id, s]));
  const items = new Set(catalogue.items.map((i) => `${i.type}:${i.id}`));
  const shows = (s: Section, seen: Set<string>): boolean => {
    if (s.available === false || seen.has(s.id)) return false;
    const inside = new Set(seen).add(s.id);
    return s.links.some((l) => {
      if (l.type !== "CATEGORY") return items.has(`${l.type}:${l.id}`);
      const child = sections.get(l.id);
      return child !== undefined && shows(child, inside);
    });
  };
  return shows(section, new Set()) ? null : "Não aparece no totem: sem itens";
}

/** A category as a row: of a menu (`kind` "Categoria") or inside another ("Subcategoria"). */
export function categoryRow(
  catalogue: Rows,
  link: Link,
  { kind, menuId }: { kind: "Categoria" | "Subcategoria"; menuId?: string },
): ListRow {
  const section = catalogue.sections.find((s) => s.id === link.id);
  return {
    ...link,
    name: section?.name ?? link.id,
    // On a menu every row is a category: only the count.
    kind: section ? (kind === "Categoria" ? "" : `${kind} · `) + categoryCount(catalogue, section) : kind,
    imageUrl: section ? photoOf(catalogue, section.links) : null,
    price: null,
    unavailable: false,
    warning: section ? kioskGap(catalogue, section) : null,
    groups: [],
    href: section ? categoryHref(section.id, { menuId }) : null,
    hrefLabel: "Abrir categoria",
  };
}

/** A product in a category: photo, price ("a partir de" for sized items), groups, a link to edit it. */
export function productRow(catalogue: Rows, link: Link, from: { sectionId?: string; menuId?: string } = {}): ListRow {
  const item = catalogue.items.find((i) => i.id === link.id);
  if (!item) {
    return { ...link, name: link.id, kind: "", imageUrl: null, price: null, unavailable: false, groups: [], href: null };
  }
  let price: string | null = item.price == null ? null : formatMoney(item.price);
  if (item.type === "SIZED_ITEM") {
    const sizes = item.links
      .flatMap((l) => (l.type === "ITEM" ? [catalogue.items.find((i) => i.id === l.id)?.price] : []))
      .filter((p) => p != null);
    price = sizes.length ? `a partir de ${formatMoney(Math.min(...sizes))}` : null;
  }
  const groups = new Map(catalogue.groups.map((g) => [g.id, g.name]));
  return {
    ...link,
    name: item.name,
    kind: TYPE_LABEL[item.type] ?? item.type,
    imageUrl: photoOf(catalogue, item.links),
    price,
    unavailable: item.available === false,
    groups: item.links.flatMap((l) =>
      l.type === "MODIFIERS" || l.type === "COMBO_MAIN" || l.type === "COMBO_SIDE" ? [groups.get(l.id) ?? l.id] : [],
    ),
    href: itemHref(item.id, from),
    hrefLabel: "Editar item",
  };
}

/** One row of a category's contents: a subcategory or a product. */
export function contentRow(catalogue: Rows, link: Link, from: { sectionId: string; menuId?: string }): ListRow {
  return link.type === "CATEGORY"
    ? categoryRow(catalogue, link, { kind: "Subcategoria", menuId: from.menuId })
    : productRow(catalogue, link, from);
}

/** A group, combo part or swap sell of an item: what it is, how many options, a link to edit it. */
export function groupRow(catalogue: Rows, link: Link): ListRow {
  const base = { ...link, imageUrl: null, price: null, unavailable: false, groups: [] };
  if (link.type === "SWAP_SELL") {
    const swap = catalogue.swapSells.find((s) => s.id === link.id);
    const count = swap?.links.length ?? 0;
    return {
      ...base,
      name: swap?.name ?? link.id,
      kind: `${TYPE_LABEL.SWAP_SELL} · ${plural(count, "produto", "produtos")}`,
      href: "/admin/selos",
      hrefLabel: "Editar oferta",
    };
  }
  const group = catalogue.groups.find((g) => g.id === link.id);
  const count = group?.links.filter((l) => l.type !== "IMAGE").length ?? 0;
  return {
    ...base,
    name: group?.name ?? link.id,
    kind: `${TYPE_LABEL[link.type] ?? link.type} · ${plural(count, "opção", "opções")}`,
    href: group ? `/admin/grupos/${encodeURIComponent(group.id)}` : null,
    hrefLabel: "Editar grupo",
  };
}
