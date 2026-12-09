import type { KioskMenu, Section } from "@/lib/kiosk/menu-graph";

/**
 * The sections along `path` (ids from the top category down), cut at the first
 * id that does not resolve under the one before it. An empty path, or a top id
 * the menu no longer has, is the first category. Empty only for a menu with no
 * categories.
 */
export function resolveTrail(menu: KioskMenu, path: string[]): Section[] {
  const top = menu.sections.find((s) => s.id === path[0]) ?? menu.sections[0];
  if (!top) return [];
  const trail = [top];
  if (top.id !== path[0]) return trail;
  for (const id of path.slice(1)) {
    const next = trail.at(-1)!.sections.find((s) => s.id === id);
    if (!next) break;
    trail.push(next);
  }
  return trail;
}
