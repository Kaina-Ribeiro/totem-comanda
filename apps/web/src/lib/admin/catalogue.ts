import "server-only";

import { isDeepStrictEqual } from "node:util";

import { coreApi } from "@/lib/core/client";
import { isServed } from "@/lib/core/served";
import type { components } from "@/lib/core-api";

import type { AdminItem, Badge, Environment, Group, Item, Section, SwapSell } from "./catalogue-form";
import { attempt, type FormState } from "./form";
import { describeMenuErrors, describeUses, type NameOf } from "./menu-errors";
import { AdminApiError, asOwner } from "./session";

type Image = components["schemas"]["MediaAsset"];

/** Everything the v2 menu editor links between, loaded in one go. */
export type Catalogue = {
  sections: Section[];
  items: AdminItem[];
  groups: Group[];
  swapSells: SwapSell[];
  images: Image[];
  badges: Badge[];
  /** Empty where the Core API does not serve them (`environments` in CORE_UNSERVED). */
  environments: Environment[];
};

export const listEnvironments = () => asOwner((headers) => coreApi().GET("/v2/admin/environments", { headers }));

export async function loadCatalogue(): Promise<Catalogue> {
  const [sections, items, groups, swapSells, images, badges] = await Promise.all([
    asOwner((headers) => coreApi().GET("/v2/admin/sections", { headers })),
    asOwner((headers) => coreApi().GET("/v2/admin/items", { headers })),
    asOwner((headers) => coreApi().GET("/v2/admin/modifier-groups", { headers })),
    asOwner((headers) => coreApi().GET("/v2/admin/swap-sells", { headers })),
    asOwner((headers) => coreApi().GET("/v2/admin/images", { headers })),
    asOwner((headers) => coreApi().GET("/v2/admin/badges", { headers })),
  ]);
  // Read after the calls above: CORE_UNSERVED exists only at request time.
  const environments = isServed("environments") ? await listEnvironments() : [];
  return { sections, items, groups, swapSells, images, badges, environments };
}

/** pt-BR names of a catalogue, for MENU_INVALID messages. */
export function namesOf(catalogue: Catalogue): NameOf {
  const names = new Map<string, string>();
  for (const e of [...catalogue.sections, ...catalogue.items, ...catalogue.groups, ...catalogue.swapSells]) {
    names.set(`${e.type}:${e.id}`, e.name);
  }
  return (type, id) => names.get(`${type}:${id}`);
}

export const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((e) => [e.id, e]));

export const putSection = (body: Section) =>
  asOwner((headers) =>
    coreApi().PUT("/v2/admin/sections/{sectionId}", { headers, params: { path: { sectionId: body.id } }, body }),
  );

export const putItem = (body: AdminItem) =>
  asOwner((headers) => coreApi().PUT("/v2/admin/items/{itemId}", { headers, params: { path: { itemId: body.id } }, body }));

export const deleteItem = (itemId: string) =>
  asOwner((headers) => coreApi().DELETE("/v2/admin/items/{itemId}", { headers, params: { path: { itemId } } }));

export const putGroup = (body: Group) =>
  asOwner((headers) =>
    coreApi().PUT("/v2/admin/modifier-groups/{modifierGroupId}", {
      headers,
      params: { path: { modifierGroupId: body.id } },
      body,
    }),
  );

export const putSwapSell = (body: SwapSell) =>
  asOwner((headers) =>
    coreApi().PUT("/v2/admin/swap-sells/{swapSellId}", { headers, params: { path: { swapSellId: body.id } }, body }),
  );

export const putEnvironment = (body: Environment) =>
  asOwner((headers) =>
    coreApi().PUT("/v2/admin/environments/{environmentId}", {
      headers,
      params: { path: { environmentId: body.id } },
      body,
    }),
  );

export const deleteEnvironment = (environmentId: string) =>
  asOwner((headers) =>
    coreApi().DELETE("/v2/admin/environments/{environmentId}", { headers, params: { path: { environmentId } } }),
  );

/**
 * Whether two entities say the same, whatever the order of their keys (the Core
 * API writes a link as {id, type}, a reader builds {type, id}). It leaves out
 * what is empty and a blank field reads as null: both mean the same.
 */
const same = (a: unknown, b: unknown) => {
  const written = (value: unknown) => JSON.parse(JSON.stringify(value, (_, field) => field ?? undefined)) as unknown;
  return isDeepStrictEqual(written(a), written(b));
};

/**
 * The options (or sizes) of a group or sized item as the undoable first part
 * of `saveBoth()`: saves the new and changed ones; undo puts changed ones back
 * and deletes new ones, so a failed group save leaves nothing half saved.
 * Null when nothing changed.
 */
export function optionsPart(options: Item[], before: ReadonlyMap<string, AdminItem>) {
  const changed = options.filter((o) => {
    const current = before.get(o.id);
    if (!current) return true;
    const { displayPrice: _, ...rest } = current as Item;
    return !same(rest, o);
  });
  if (!changed.length) return null;
  const saved: Item[] = [];
  return {
    label: changed.length === 1 ? "a opção" : "as opções",
    save: async () => {
      for (const option of changed) {
        await putItem(option);
        saved.push(option);
      }
    },
    undo: async () => {
      for (const option of saved.reverse()) {
        const previous = before.get(option.id);
        if (previous) {
          const { displayPrice: _, ...rest } = previous as Item;
          await putItem(rest as AdminItem);
        } else {
          await deleteItem(option.id);
        }
      }
    },
  };
}

/**
 * The categories an item moves into or out of, as the undoable first part of
 * `saveBoth()` (COM-188): one PUT per changed category. If one PUT fails, the
 * ones already saved are put back before the error goes on. Null when none changed.
 */
export function sectionsPart(changes: Array<{ before: Section; after: Section }>) {
  if (!changes.length) return null;
  const saved: Section[] = [];
  const undo = async () => {
    for (const before of saved.reverse()) await putSection(before);
    saved.length = 0;
  };
  return {
    label: changes.length === 1 ? "a categoria" : "as categorias",
    save: async () => {
      for (const { before, after } of changes) {
        try {
          await putSection(after);
        } catch (error) {
          await undo();
          throw error;
        }
        saved.push(before);
      }
    },
    undo,
  };
}

/** The next free `comboMealId` for a new combo (Go keeps it afterwards). */
export function nextComboId(items: AdminItem[]): number {
  const ids = items.map((i) => (i.type === "COMBO_MEAL" ? i.comboMealId : 0));
  return Math.max(0, ...ids) + 1;
}

/**
 * `attempt()` for catalogue saves: a `MENU_INVALID` answer lists each broken
 * rule with the entities' names, read from the catalogue as it is now.
 * `creating` names the entity of a create, which the catalogue does not have
 * yet; `deleting` says where the entity is still used instead (COM-184).
 */
export async function attemptCatalogue(
  work: () => Promise<string | void | FormState>,
  { creating, deleting = false }: { creating?: { type: string; name: string } | null; deleting?: boolean } = {},
): Promise<FormState> {
  const caught: { error?: AdminApiError } = {};
  const state = await attempt(async () => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AdminApiError && error.code === "MENU_INVALID") caught.error = error;
      throw error;
    }
  });
  const errors = caught.error?.errors;
  if (!errors?.length) return state;
  const names = await loadCatalogue()
    .then(namesOf)
    .catch((): NameOf => () => undefined);
  if (deleting) {
    return { error: "Não dá para apagar: ainda está em uso. Tire antes de:", problems: describeUses(errors, names) };
  }
  const nameOf: NameOf = (type, id) => names(type, id) ?? (type === creating?.type && creating.name ? creating.name : undefined);
  return { ...state, problems: describeMenuErrors(errors, nameOf) };
}

/** Ids of items used as an option of a group or a size of a sized item. */
export function optionIds(catalogue: Pick<Catalogue, "items" | "groups">): Set<string> {
  const ids = new Set<string>();
  for (const g of catalogue.groups) for (const l of g.links) if (l.type !== "IMAGE") ids.add(l.id);
  for (const i of catalogue.items) {
    if (i.type === "SIZED_ITEM") for (const l of i.links) if (l.type === "ITEM") ids.add(l.id);
  }
  return ids;
}

/** Who links each entity (`TYPE:id` → parent names), for "Onde aparece". */
export function parentsOf(catalogue: Catalogue, menus: Array<{ name: string; root: { type: string; id: string }[] }> = []) {
  const parents = new Map<string, string[]>();
  const add = (key: string, name: string) => parents.set(key, [...(parents.get(key) ?? []), name]);
  for (const m of menus) for (const l of m.root) add(`${l.type}:${l.id}`, `Cardápio ${m.name}`);
  for (const e of [...catalogue.sections, ...catalogue.items, ...catalogue.groups, ...catalogue.swapSells]) {
    for (const l of e.links) if (l.type !== "IMAGE") add(`${l.type}:${l.id}`, e.name);
  }
  return (type: string, id: string) => parents.get(`${type}:${id}`) ?? [];
}

/** The IMAGE an entity shows (its first IMAGE link), or null. */
export const imageOf = (links: { type: string; id: string }[]) => links.find((l) => l.type === "IMAGE")?.id ?? null;
