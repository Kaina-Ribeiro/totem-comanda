---
paths:
  - 'apps/web/src/app/admin/**'
  - 'apps/web/src/components/admin/**'
  - 'apps/web/src/lib/admin/**'
---

# Back office: forms, menu editor, tables, groups and loading

- Back office forms (`apps/web/src/lib/admin/form.ts`): read prices with `readPrice()` / `priceField()`
  (decimal BRL), which refuse what is not a price and never guess. A form saved through
  two Core calls uses `saveBoth()`: the part that can be read back and undone goes first, and it is
  put back if the second call fails. The contract has no atomic save.
- Back office selects and photos (COM-183): use `<Select>` (`components/admin/ui.tsx`), never a bare
  `<select>`: after a save the form resets to its defaults, and React does not update a mounted
  select's default, so the next save sent the old value (a photo just uploaded was lost).
  `ActionForm` makes photos over 1 MB smaller in the browser before sending (`lib/admin/photos.ts`,
  longest side 1920 px), because the Core API takes 5 MB and a Server Action stops at 6.
- Back office menu editor (COM-147): every form is read by a pure reader in
  `src/lib/admin/catalogue-form.ts` (FormData + current entity → v2 body; fields the form does not
  show are kept), tested on its own and by `reference-menu.test.ts`, which builds the MODELS 5.20
  menu through those readers (`MOCK_API_URL=http://localhost:4010` runs it through Prism). Catalogue
  saves go through `attemptCatalogue()` (`src/lib/admin/catalogue.ts`), which lists each
  `MENU_INVALID` rule by entity name.
- Menu editor usability (COM-187, plan `docs/plans/menu-editor-usability.md`): the admin may have
  client components; the "minimal client" rule is the kiosk's. Two save modes: link lists
  (`LinkList`, `components/admin/link-list.tsx`) save at once through `saveLinks({ kind, id }, links)`
  (`withContents`, `withRoot`, `withGroups`, `withProducts` keep what the list does not show), with
  "Desfazer" and ↑↓; field forms pass `saveBar` to
  `ActionForm` (sticky bar, "Descartar", and `useLeaveGuard` asks before leaving with edits). The
  category form posts no content rows, and `readSection` keeps the current contents then. Photos
  go through `PhotoField` (upload, drop, gallery, "Remover"); deletes through `DeleteButton`, which
  asks with the entity's `name`.
- Menu editor hierarchy (COM-192): `/admin/cardapios?cardapio=<id>` lists the menus and edits the
  chosen one (its categories as a `LinkList`, then name and hours); `/admin/categorias` is a lean
  list (count, menus, "No totem" switch that saves at once) and each category has its own page
  `/admin/categorias/[id]` (contents, fields, delete; `?abrir=` redirects there), `/nova` creates
  one. Breadcrumbs come from `lib/admin/trail.ts`: a link from a menu or a category carries
  `?cardapio=` / `?categoria=` (`categoryHref`, `itemHref` in `lib/admin/list-rows.ts`) so the item
  page reads "Cardápios › Manhã › Pastéis › Item". The item page is `FormTabs` (Básico, Foto,
  Selos, Mais): one form, every panel stays mounted (hidden) so one save sends all; a tab whose
  field shows an error (`data-field-error`) or a required field left empty is marked red and opens.
  A list inside a field form (the item's groups) carries `data-instant`, so `ActionForm` does not
  count its search as an unsaved edit. Readers keep the saved links when a form posts no link rows
  (`readItem`, `readMenu`, `readSwapSell`). No loose "← Itens" links: a `Breadcrumb` or a
  secondary button.
  A category the kiosk leaves out carries a red badge from `kioskGap()` (`lib/admin/list-rows.ts`,
  COM-193): "Não aparece no totem: desligada" or "…: sem itens" (no product, no subcategory that shows). A sold-out
  product still shows on the kiosk, greyed out, so "todos esgotados" is not a gap; hours are left out.
- Menu editor search and fields (COM-188): `Picker` (`components/admin/picker.tsx`) is the searchable
  pick. With `name` it posts its chips with the form ("✕" takes one out; the form's "Descartar" puts
  the saved ones back); with `onPick` it saves one pick at once (a category's contents). `OptionRows`
  (`option-rows.tsx`, client) orders with ↑↓: the order is the row's position, so there is no number
  to type. `Switch` (`ui.tsx`) is an on/off. A reader's `VALIDATION_FAILED` carries the field name
  (`AdminApiError.field`): `attempt()` returns it as `fieldErrors`, and a `Field` with that `name`
  shows "Confira este campo." under its input. An item's categories (`Categorias`, posted with the
  `categories` marker) save as `sectionsPart()` first, one PUT per changed category, undone if the
  item fails (`lib/admin/item-sections.ts`). The item list reads `q` and `filtro` from the URL
  (`lib/admin/item-list.ts`).
- Back office "Mesas" (COM-181): the store's tables for the waiter app. The list rules (one
  number, a range of at most 200, the contract's `^[1-9][0-9]{0,3}$`) and the messages of a refused
  save live in `src/lib/admin/tables.ts`; the editor (`components/admin/tables-editor.tsx`) keeps
  the list in its own state and "Salvar" sends it whole in one `PUT /v2/admin/tables`. A `409
  TABLE_HAS_OPEN_CHECK` or a `422` saves nothing: the owner's edited list stays on screen with the
  tables named. Behind `tables` in `CORE_UNSERVED`: no menu entry and `/admin/mesas` is a 404.
- Back office groups (COM-185): an option is an item and the same one may sit in several groups;
  the group form links existing ones ("Puxar opções que já existem", field `opt.add`,
  `src/lib/admin/group-options.ts`) and each shared row says where else it shows, because an edit
  there changes every group. Menu products are not offered: their price would add to the combo's.
  The Core API refuses one option in two groups of the same item.
- Back office size groups (COM-215): each size row of a sized item posts the group it opens (`opt.N.nested`, "Grupo deste
  tamanho"), so an extra can cost more on the larger size. Keep the field on every row that can open
  a group: `readOptionRows` reads it missing as "Nenhum", and a save then drops the group. The
  selects read `openableGroups()`: name, options and price, because groups share names.
- Back office loading (COM-140, COM-141): a page part that loads data goes in
  `<Streamed fallback={<…Skeleton />}>` (`components/admin/skeleton.tsx`), never a bare
  `<Suspense>` (only the panel layout's shell and the login page keep one: nothing there has a
  skeleton). The skeleton has the page's shape with its fixed labels as real text; the
  content then fades in at the same spot, without sliding. `NavProgress` and the page entrance live in
  `app/admin/(panel)/admin.css` + `template.tsx`, admin only. With `cacheComponents`, visited
  pages stay in `<main>` hidden (`display: none`): never rely on `:nth-child` across pages or on
  the URL changing as "the new page is on screen".
