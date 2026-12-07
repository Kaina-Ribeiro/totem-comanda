# Menu editor usability — plan

Spec: `docs/specs/2026-12-07-menu-editor-usability-design.md` (Bruno's list, Kai's decisions of
7 Dec 2026). One PR per phase into the open `release/v0.10`. Status: ⏳ pending · 🔨 in progress · ✅ merged.

## Phase 1 — quick wins, no new dependency (COM-187) ✅

| # | Task | Bruno's item | Status |
|:--|:--|:--|:--|
| 1.1 | `PhotoField` (client): drop/click area "Enviar foto" / "Trocar foto", big preview, "Remover", gallery of uploaded photos instead of the file-name select, specs in an info tooltip. Replaces `ImageField` on item and category. | 1.1, 1.2 | ✅ |
| 1.2 | `DeleteButton` becomes a "Zona de perigo" block that asks "Apagar “<nome>”?" before deleting; every caller passes the name. | 1.4 | ✅ |
| 1.3 | Category contents (`SectionContents`, client): remove ✕ saves at once with "Desfazer"; ↑↓ arrows save at once; "Adicionar" saves at once; the category form no longer posts contents and `readSection` keeps them. | 2.1, 2.2 (arrows) | ✅ |
| 1.4 | Content rows show photo, price ("a partir de" for sized items), "Indisponível", option groups as chips, and link to the item page. | 2.3, 2.4 | ✅ |
| 1.5 | `ActionForm` `saveBar`: sticky bar with status, "Descartar", "Salvar"; unsaved-changes warning on leaving (link click and tab close). Item page and category form use it. | 4.1, 4.2 | ✅ |

Done when: `npm run typecheck && npm run lint && npm test` pass, and the category and item pages
are seen at 375 / 768 / 1024 / 1440 px against the mock.

## Phase 2 — search and the item's categories (COM-189) ✅

| # | Task | Bruno's item | Status |
|:--|:--|:--|:--|
| 2.1 | Searchable multi-pick (`Picker`): add to a category, cross-sell (chips), groups on an item; menu "Criar novo item" / "Adicionar existente". | 1.3, 5.1 | ✅ |
| 2.2 | "Categorias" field on the item page (one `PUT` per changed category, `saveBoth`-style undo); "Aparece em" badges link to their category. | 3.2 | ✅ |
| 2.3 | Search and filter on the item list (`q`, `filtro` in the URL). | 5.2 | ✅ |
| 2.4 | Validation errors next to the field (readers throw with the field name; `Field name=` shows it). | 4.3 | ✅ |
| 2.5 | `OptionRows`: ↑↓ instead of "Pos.", "+ Adicionar opção" instead of 2 blank rows; "Disponível" and "Mostrar no totem" as switches. | 6.1–6.3 | ✅ |

## Phase 3 — hierarchy (COM-192) 🔨 PR open; drag ⏳

| # | Task | Bruno's item | Status |
|:--|:--|:--|:--|
| 3.1 | Navigation by hierarchy: menu → its categories → category page → items; lean category list with "Nova categoria" on top (canvas A10, A11). | 3.1, 3.3 | ✅ |
| 3.2 | Item page in tabs (Básico, Foto, Selos, Mais), tab with an error marked red (canvas A6). "Horário" left out: an item has no hours in the contract (question for Kai). | 3.4 | ✅ |
| 3.3 | Loose links become breadcrumbs or secondary buttons. | 1.5 | ✅ |
| 3.4 | Drag to reorder with `@dnd-kit` — **ask Kai first** (new production dependency); arrows stay as fallback. Optional tree view. | 2.2 | ⏳ waits on Kai |
| 3.5 | Immediate-save lists for the other link lists (menu categories, item groups, swap sell products). | — | ✅ |
