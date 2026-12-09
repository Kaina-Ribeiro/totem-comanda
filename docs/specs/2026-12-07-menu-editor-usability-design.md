# Menu editor usability (COM-187+) — design

Source: Bruno's list "Comanda — editor de cardápio: melhorias de usabilidade" (7 Dec 2026), decided
with Kai the same day. Plan and status: `docs/plans/menu-editor-usability.md`.

## Why

The back office menu editor is a set of long server-only forms: everything is ticked, typed and
then sent by one "Salvar" at the end of the page. Removing an item from a category, reordering,
uploading a photo and deleting all look and behave like form fields, not actions. The owner (the
pastelaria, on desktop and phone) needs an editor that reads like the menu itself (menu →
categories → items) and answers every action at once.

## Goals

- Things that act look like buttons: photo upload, picking an uploaded photo, add, remove, delete.
- A category's content list acts at once: remove (with "Desfazer"), reorder, add, and each row
  shows photo, price, "Indisponível" and option groups, with a way to edit the item.
- Saving is visible from anywhere on the page; leaving with unsaved changes warns.
- Navigation follows the menu's hierarchy (phase 3).

## Non-goals

- No contract change: every action is an existing `PUT`/`DELETE` of the v2 admin API.
- No change to the kiosk, the kitchen or their bundle.
- Allergens stay checkboxes (few and fixed).

## Decisions (Kai, 7 Dec 2026)

1. **Ordering: arrows now, drag later.** ↑↓ buttons (as in canvas A11) in phase 1; drag with
   `@dnd-kit` only in phase 3, and only with Kai's yes then (new production dependency).
2. **Two save modes, by what is edited.**
   - Lists (a category's contents; later the other link lists): every action saves at once, one
     `PUT` of the parent, with "Desfazer" for a removal.
   - Fields (name, photo, hours, prices…): a sticky bar with "Descartar" and "Salvar", the saved or
     error message in it, and a warning when leaving the page with unsaved changes.
   Autosave was rejected: more failure states when the Core API refuses (`MENU_INVALID`).
3. **Editing an item from a category opens the item's page** (`/admin/itens/[id]`), which later
   gets tabs and a breadcrumb "Cardápio › Categoria › Item". A side panel was rejected: it fits a
   phone badly and duplicates the item form.

## Constraints

- The admin may use client components (it already has `ActionForm`, `TablesEditor`, nav). The
  "minimal client" rule is the kiosk's (ARM board), not the back office's.
- Catalogue saves go through `attemptCatalogue()`; readers in `lib/admin/catalogue-form.ts` keep
  what a form does not show. A category form without content rows keeps the current contents.
- `<Select>` for every select (COM-183); photos are shrunk in the browser by `ActionForm`.
- Visited admin pages stay mounted hidden (`cacheComponents`): the leave warning registers in an
  effect, so a hidden page does not keep warning.
- No `backdrop-filter` on things that scroll; the sticky bar is solid.

## Approaches considered

- Ordering: drag now (`@dnd-kit`, +~10 KB gzip on admin) / arrows now, drag later (picked) / arrows
  only. Arrows match the canvas and need no dependency.
- Saving: sticky bar + immediate lists (picked) / autosave everywhere / keep bottom button.
- Item editing from a category: item page (picked) / side panel.

## Left to the builder

Exact copy of hints and empty states (pt-BR, the owner's words), visuals within the admin tokens,
and how the phases split into PRs (one per phase).
