import type { Link } from "./catalogue-form";
import { categoryHref } from "./list-rows";

// Breadcrumbs of the menu editor (COM-192): Cardápios › Manhã › Pastéis › Pastel
// de carne, following the menu's hierarchy. A page opened from a menu or a
// category (`?cardapio=`, `?categoria=`) follows that path; otherwise the
// first menu that reaches it.

export type Crumb = { label: string; href: string | null };

type Linker = { id: string; name: string; links: Link[] };
type Menu = { id: string; name: string; root: Link[] };

/** The categories from the menu's top down to `sectionId`, or null when the menu does not reach it. */
function pathFrom(sections: Linker[], menu: Menu, sectionId: string): Linker[] | null {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const queue: Linker[][] = menu.root.flatMap((l) => {
    const s = l.type === "CATEGORY" ? byId.get(l.id) : undefined;
    return s ? [[s]] : [];
  });
  const seen = new Set<string>();
  while (queue.length) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    if (last.id === sectionId) return path;
    if (seen.has(last.id)) continue;
    seen.add(last.id);
    for (const l of last.links) {
      const next = l.type === "CATEGORY" ? byId.get(l.id) : undefined;
      if (next) queue.push([...path, next]);
    }
  }
  return null;
}

/** The menu and path that reach a category: the preferred menu first, then the others in order. */
function reach(sections: Linker[], menus: Menu[], sectionId: string, menuId?: string) {
  const ordered = [...menus.filter((m) => m.id === menuId), ...menus.filter((m) => m.id !== menuId)];
  for (const menu of ordered) {
    const path = pathFrom(sections, menu, sectionId);
    if (path) return { menu, path };
  }
  return null;
}

/** Crumbs down to a category; the category itself links to its page when `linkLast`. */
function toCategory(sections: Linker[], menus: Menu[], section: Linker, menuId: string | undefined, linkLast: boolean): Crumb[] {
  const found = reach(sections, menus, section.id, menuId);
  if (!found) {
    return [
      { label: "Categorias", href: "/admin/categorias" },
      { label: section.name, href: linkLast ? categoryHref(section.id) : null },
    ];
  }
  const { menu, path } = found;
  return [
    { label: "Cardápios", href: "/admin/cardapios" },
    { label: menu.name, href: `/admin/cardapios?cardapio=${encodeURIComponent(menu.id)}` },
    ...path.map((s, i) => ({
      label: s.name,
      href: i < path.length - 1 || linkLast ? categoryHref(s.id, { menuId: menu.id }) : null,
    })),
  ];
}

/** A category page's breadcrumb: Cardápios › Manhã › [Pastéis ›] Doces, or Categorias › Doces when no menu shows it. */
export function categoryTrail(sections: Linker[], menus: Menu[], sectionId: string, menuId?: string): Crumb[] {
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return [{ label: "Categorias", href: "/admin/categorias" }];
  return toCategory(sections, menus, section, menuId, false);
}

/**
 * An item page's breadcrumb: Cardápios › Manhã › Pastéis › Pastel de carne,
 * through the category it was opened from when it is still there, else the
 * first category a menu reaches, else any category; Itens › Pastel de carne
 * when no category holds it.
 */
export function itemTrail(
  sections: Linker[],
  menus: Menu[],
  item: { id: string; type: string; name: string },
  from: { sectionId?: string; menuId?: string } = {},
): Crumb[] {
  const holds = (s: Linker) => s.links.some((l) => l.id === item.id && l.type === item.type);
  const holders = sections.filter(holds);
  const section =
    holders.find((s) => s.id === from.sectionId) ??
    holders.find((s) => reach(sections, menus, s.id, from.menuId)) ??
    holders[0];
  const last = { label: item.name, href: null };
  if (!section) return [{ label: "Itens", href: "/admin/itens" }, last];
  return [...toCategory(sections, menus, section, from.menuId, true), last];
}
