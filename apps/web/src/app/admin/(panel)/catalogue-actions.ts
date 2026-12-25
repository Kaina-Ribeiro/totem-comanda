"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { attemptCatalogue, deleteEnvironment, putItem, putSection, putSwapSell } from "@/lib/admin/catalogue";
import { withContents, withGroups, withProducts, withRoot } from "@/lib/admin/catalogue-form";
import { type FormState, text } from "@/lib/admin/form";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";

/** Every back-office page shows the catalogue somewhere: refresh them all after a save. */
export async function refreshAdmin() {
  revalidatePath("/admin", "layout");
}

const DELETE = {
  section: (id: string) =>
    asOwner((headers) => coreApi().DELETE("/v2/admin/sections/{sectionId}", { headers, params: { path: { sectionId: id } } })),
  item: (id: string) =>
    asOwner((headers) => coreApi().DELETE("/v2/admin/items/{itemId}", { headers, params: { path: { itemId: id } } })),
  group: (id: string) =>
    asOwner((headers) =>
      coreApi().DELETE("/v2/admin/modifier-groups/{modifierGroupId}", { headers, params: { path: { modifierGroupId: id } } }),
    ),
  swapSell: (id: string) =>
    asOwner((headers) => coreApi().DELETE("/v2/admin/swap-sells/{swapSellId}", { headers, params: { path: { swapSellId: id } } })),
  badge: (id: string) =>
    asOwner((headers) => coreApi().DELETE("/v2/admin/badges/{badgeId}", { headers, params: { path: { badgeId: id } } })),
  coupon: (id: string) =>
    asOwner((headers) =>
      coreApi().DELETE("/v2/admin/discount-rules/{discountRuleId}", { headers, params: { path: { discountRuleId: id } } }),
    ),
  menu: (id: string) =>
    asOwner((headers) => coreApi().DELETE("/v2/admin/menus/{menuId}", { headers, params: { path: { menuId: id } } })),
  environment: deleteEnvironment,
} as const;

/** A list that saves at once (COM-187, COM-192): whose links it is. */
export type LinkTarget = { kind: "section" | "menu" | "item" | "swapSell"; id: string };

type Links = Array<{ type: string; id: string }>;

const GONE: Record<LinkTarget["kind"], string> = {
  section: "Essa categoria não existe mais. Recarregue a página.",
  menu: "Esse cardápio não existe mais. Recarregue a página.",
  item: "Esse item não existe mais. Recarregue a página.",
  swapSell: "Essa oferta não existe mais. Recarregue a página.",
};

/** Reads the target fresh and puts it back with these links, in this order. False when it is gone. */
const SAVE_LINKS: Record<LinkTarget["kind"], (id: string, links: Links) => Promise<boolean>> = {
  section: async (id, links) => {
    const current = (await asOwner((headers) => coreApi().GET("/v2/admin/sections", { headers }))).find((s) => s.id === id);
    if (current) await putSection(withContents(current, links));
    return !!current;
  },
  menu: async (id, links) => {
    const current = (await asOwner((headers) => coreApi().GET("/v2/admin/menus", { headers }))).find((m) => m.id === id);
    if (current) {
      await asOwner((headers) =>
        coreApi().PUT("/v2/admin/menus/{menuId}", { headers, params: { path: { menuId: id } }, body: withRoot(current, links) }),
      );
    }
    return !!current;
  },
  item: async (id, links) => {
    const current = (await asOwner((headers) => coreApi().GET("/v2/admin/items", { headers }))).find((i) => i.id === id);
    if (current) await putItem(withGroups(current, links));
    return !!current;
  },
  swapSell: async (id, links) => {
    const current = (await asOwner((headers) => coreApi().GET("/v2/admin/swap-sells", { headers }))).find((s) => s.id === id);
    if (current) await putSwapSell(withProducts(current, links));
    return !!current;
  },
};

/**
 * Saves a list of links in this order, at once (COM-187, COM-192): a
 * category's contents, a menu's categories, an item's groups, a swap sell's
 * products. `LinkList` calls it for every remove, undo, move and add.
 */
export async function saveLinks(target: LinkTarget, links: Links): Promise<FormState> {
  return attemptCatalogue(async () => {
    if (!(target.kind in SAVE_LINKS)) throw new Error(`unknown list ${target.kind}`);
    if (!(await SAVE_LINKS[target.kind](target.id, links))) return { error: GONE[target.kind] };
    await refreshAdmin();
    return "Salvo.";
  });
}

/** Shows or hides a category in the kiosk, at once (COM-192: the switch on the category list). */
export async function setSectionShown(sectionId: string, shown: boolean): Promise<FormState> {
  return attemptCatalogue(async () => {
    const current = (await asOwner((headers) => coreApi().GET("/v2/admin/sections", { headers }))).find(
      (s) => s.id === sectionId,
    );
    if (!current) return { error: GONE.section };
    await putSection({ ...current, available: shown });
    await refreshAdmin();
    return shown ? "No totem." : "Fora do totem.";
  });
}

/**
 * Deletes one catalogue entity (`kind`, `id`). Go refuses with MENU_INVALID
 * while something links it, and the owner sees where it is used. `then` goes there after.
 */
export async function deleteEntity(_: FormState, form: FormData): Promise<FormState> {
  const kind = text(form, "kind") as keyof typeof DELETE;
  const id = text(form, "id");
  const then = text(form, "then");
  const state = await attemptCatalogue(async () => {
    if (!(kind in DELETE)) throw new Error(`unknown kind ${kind}`);
    await DELETE[kind](id);
    await refreshAdmin();
    return "Apagado.";
  }, { deleting: true });
  if (!state.error && then.startsWith("/admin")) redirect(then);
  return state;
}
