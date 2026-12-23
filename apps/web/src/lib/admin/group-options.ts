import { formatMoney } from "@/lib/format/money";

import type { AdminItem, Group, Item } from "./catalogue-form";

// An option is an item, and the same one may sit in several groups: a change in
// one group is a change in all of them. Only options of groups are reused, never
// a menu product, whose price would be added to the combo's (COM-185).

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

/** The options `group` (null for a new one) can take from the other groups, under each group's name. */
export function reusableOptions(
  group: Group | null,
  groups: Group[],
  items: AdminItem[],
): Array<{ id: string; name: string; options: Item[] }> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const taken = new Set(group?.links.map((l) => l.id));
  return groups
    .filter((g) => g.id !== group?.id)
    .map((g) => ({
      id: g.id,
      name: g.name,
      options: g.links
        .filter((l) => l.type !== "IMAGE" && !taken.has(l.id))
        .map((l) => byId.get(l.id))
        .filter((i): i is Item => !!i && i.type !== "COMBO_MEAL")
        // An option that opens this group would lead back to itself.
        .filter((i) => !group || !i.links.some((l) => l.type === "MODIFIERS" && l.id === group.id)),
    }))
    .filter((g) => g.options.length > 0)
    .sort(byName);
}

/** The other groups that show the same option, by name. */
export function otherGroupsOf(optionId: string, group: Group | null, groups: Group[]): string[] {
  return groups
    .filter((g) => g.id !== group?.id && g.links.some((l) => l.type !== "IMAGE" && l.id === optionId))
    .map((g) => g.name);
}

/**
 * The groups an option or a size can open, as their select reads them. Many
 * share a name (every "Adicionais" of a pastel), so each also says its options
 * in order and their price: the one they share, or the lowest to the highest.
 */
export function openableGroups(groups: Group[], items: AdminItem[], except?: string): Array<{ id: string; label: string }> {
  const byId = new Map(items.map((i) => [i.id, i]));
  return groups
    .filter((g) => g.type === "MODIFIERS" && g.id !== except)
    .map((g) => ({ id: g.id, label: groupLabel(g, byId) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function groupLabel(group: Group, items: ReadonlyMap<string, AdminItem>) {
  const options = group.links
    .filter((l) => l.type !== "IMAGE")
    .map((l) => items.get(l.id))
    .filter((i): i is Item => !!i);
  if (options.length === 0) return group.name;
  const prices = options.map((o) => o.price);
  const [lowest, highest] = [Math.min(...prices), Math.max(...prices)];
  const price = lowest === highest ? formatMoney(lowest) : `${formatMoney(lowest)} a ${formatMoney(highest)}`;
  return [group.name, options.map((o) => o.name).join(", "), price].join(" · ");
}
