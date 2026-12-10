# "Com:" and "Sem:": totem part (kiosk basket, kitchen board, contract, mock, menu)

Date: 2026-12-10. Status: shipped in `v0.11.9` (COM-208, prod 10 Dec 2026; Bruno asked for it). The shared contract 2.4.0 (3.1) is merged.
Repository: `totem-comanda` (`apps/web`, `contract/`). Companion documents: the Core API (priced
lines, order paper) at `api/specs/2026-12-10-com-sem-modifiers-api-design.md`, and the waiter app at
`comanda_app/docs/specs/2026-12-10-com-sem-modifiers-waiter-design.md`. Section 3 is the same text
in all three.

## 1. Intent

A Casa do Pastel's guests and kitchen cannot tell what an option on an item is:

- **Kiosk basket ("Seu pedido").** A pastel line reads "Tradicional (22x9cm), Azeitona, Milho":
  the size the guest had to choose and the extras they paid for, in one sentence. The parmegiana
  reads "Feijão (cortesia), Cebola". The "Sem:" list under it (ingredients taken out, from COM-205)
  works well and is the model for the rest.
- **Kitchen board.** The card reads "Tradicional (22x9cm) · Tomate · Azeitona · Milho" and then
  "Obs.: sem Mussarela, sem Orégano". "Tomate" is an ingredient the guest kept (an `INGR` option
  sent with quantity 1), shown as if it were a choice.

The kitchen cannot do better today because the priced lines it reads (`CheckItem`) do not say which
kind each option is. The Core API part adds that (contract 2.4.0, section 3) and fixes the order
paper; the waiter app part makes table orders follow the same rules.

The owner wants every place to show the same three parts:

1. the choices (size, required choices such as flavour, sauce, sugar), as today's first line;
2. **"Com:"**, the extras added, with the price of each on the kiosk, R$ 0,00 included (the
   parmegiana's "Feijão (cortesia)");
3. **"Sem:"**, the default ingredients taken out.

How an extra is told from a choice (decided): extras use the existing `ModifierType` `INGM`
("Ingredient modifier", MODELS 5.13: "extra onion"; the back office already calls it "Ingredientes
extras"). On itodev the 21 "Adicionais" groups are switched from `MODI` to `INGM` (section 6). The
front-end rule: `INGM` goes under "Com:".

## 2. Goals, non-goals, anti-goals

Goals:

- Kiosk basket line: choices line, then "Com:" with one row per extra and its price, then "Sem:"
  as today.
- Kitchen board (card, drawer, collected view and any other view that lists a line's options):
  choices line, "Com:", "Sem:"; no prices; kept ingredients not shown. Kiosk and table orders.
- Contract 2.4.0 written and merged (done: COM-207, PR #155), served by the mock (to do).
- On itodev, the 21 "Adicionais" groups become `INGM`.

Non-goals:

- A new `ModifierType` value.
- The item screen (where the guest builds the item) and the QR menu. The waiter app has its own
  document.
- Back-office changes. `INGM` is already selectable as "Ingredientes extras"; the default for a new
  group stays `MODI`.
- Changing the production menu. Production follows with its own menu change.
- The "Embalagem viagem" extra on the sugarcane juice (take-out design, approach 4.2 C). Removing it
  is a separate menu change.
- A free-text note for the kiosk guest.

Anti-goals:

- The kitchen losing a removal, in any deploy order, whenever each screen reloads, or for an order
  placed before the change.
- An extra or a removal shown twice on the kitchen board (as a structured row and again in "Obs.:"),
  beyond the window between the Core API deploy and the end of the rollout (section 7).
- The kiosk computing a price. The price of each extra comes from `POST /v2/totals`.
- Two different lines merged on the kitchen board ("Pizza" and "Pizza sem Mussarela" shown as
  "2× Pizza").

## 3. Contract changes (same text in the three documents; the owners approve)

### 3.1 Shared contract 2.4.0

The shared contract (`totem-comanda/contract/openapi.yaml`) is owned by the totem repository; a
change needs Bruno and Kai to approve. Both sides were on **2.3.0** (take-out). This change is
**2.4.0**, additive only. MODELS `CheckItem` (9.1) has no `modifierType`, so the new fields are
Comanda extensions (`x-comanda: true`), like `CheckItem.specialNotes`.

**Status: merged (10 Dec 2026).** The contract update is in `totem-comanda` `release/v0.11`
(COM-207, PR #155, in `v0.11.7-rc`): `contract/openapi.yaml` at 2.4.0, `contract/README.md` and
the regenerated `core-api.d.ts`. That file is now the reference for the schema and field names
(`CheckItem.modifierType` and `CheckItem.removed`, a list of the new `RemovedIngredient`
`{id, name}`); the Core API and the waiter app take them from it. The totem mock serving the
fields is part of the totem implementation, not of that PR.

- `OrderItem` (the request), the ingredient rule, now written down: an option of an `INGR` group
  with `defaultQuantity > 0` that the guest keeps is sent with its quantity; one that is not sent
  was taken out. The kiosk already does this. The waiter app does not yet (it leaves kept
  ingredients out and writes "sem X" in the note); its document changes that. No field changes.
- `CheckItem.modifierType` (`ModifierType`, optional): on an option line, the type of the group the
  option was picked from; `SIZE` for a size of a `SIZED_ITEM`; absent when the group has no type.
  Absent on product lines.
- `CheckItem.removed` (optional array of `{id, name}`): on any line whose entity has `INGR` groups (a
  product, or an option with nested ingredient groups), the options of those groups with
  `defaultQuantity > 0` that the line did not pick, in menu order (group order, then option order).
  Named like the rest of the line: in the request's `language` on totals, in pt-BR on orders.
  Absent or empty when nothing was taken out.
- Both fields reach every response that carries `CheckItem`: `POST /v2/totals`, `POST /v2/orders`,
  `GET /v2/orders/{number}`, the kitchen order list and status changes, and, through the waiter
  contract, `POST /v2/waiter/totals` and the orders on a table's check.
- `specialNotes` (on `OrderItem` and `CheckItem`): once the Core API returns `removed`, the clients
  stop writing "sem X" there; it holds only a free note from the guest or the waiter.
- Version line and `README.md` updated (merged). The totem mock serves both fields (still to do,
  with the totem implementation).

### 3.2 Waiter contract 1.1.0

The waiter contract (`api/contract/waiter.yaml`) is owned by the Core API and `comanda_app`; a
change needs Bruno and Luiz to approve. It reuses the shared `OrderItem` and `CheckItem` with
`$ref`s, so 3.1 reaches it with no schema of its own. Version **1.1.0**: the description says that
table orders follow the ingredient rule of 3.1 and that table lines carry `modifierType` and
`removed`. Its existing rule "clients ignore fields they do not know" keeps older app builds safe.

### 3.3 The display rule (every screen and the paper)

| Option line | Where it goes |
| --- | --- |
| `SIZE`, `MODI`, `SURC`, or no `modifierType` | the choices |
| `INGM` | "Com:" ("2× Bacon" when quantity > 1) |
| `INGR` (an ingredient the guest kept) | not shown |
| each entry of `removed` | "Sem:" |

The rule applies at any depth: an `INGM` option inside a nested group still goes under "Com:", and
`removed` entries of nested lines go under the product's "Sem:".

A product line is read with this rule when any of its lines, at any depth, has `modifierType` or a
non-empty `removed`. Otherwise it was priced before 2.4.0 (or has neither options nor removals) and
is shown as before, with its note. Testing `modifierType` alone is not enough: a line whose options
were all removed has no option lines, only `removed`.

The rule assumes what the menu holds today (itodev, 10 Dec 2026): every `INGR` option has
`defaultQuantity` 1 and `maxChoices` 1, and no option sits in an `INGR` group and in another group
of the same product. A menu that breaks this needs the rule extended first (for example, an `INGR`
quantity above its default going under "Com:").

### 3.4 Deploy order across the three projects

0. **Now:** add `option-kinds` to `CORE_UNSERVED` on `comanda/itodev/web`, keeping the rest of the
   list. Unknown names are ignored (`served.ts`), so it is safe before the code exists, and every
   totem rc deploys to itodev by itself: without the name, a kiosk on the new rc would stop writing
   "sem X" against a Core API that has no `removed`.
1. **Totem release** with this work, then **reload every kitchen screen**. An open kitchen keeps
   the bundle it loaded and would ignore `removed`. On itodev the rc arrives by itself. In
   production (the mock, `CORE_UNSERVED` unset) the kiosks switch at once, so whoever deploys
   (Kai, outside opening hours) reloads the kitchen screens before the kiosks are used.
2. **Waiter app** build that sends kept ingredients, installed on every phone that sends table
   orders to itodev; Luiz confirms it. It works with today's Core API.
3. **Core API** with 2.4.0 on itodev. Only after steps 1 and 2: an older waiter build leaves kept
   ingredients out, so the Core API would list every ingredient of a table line as taken out; and
   once the Core API returns `removed`, the waiter app stops writing "sem X", so the kitchen must
   already read `removed`.
4. **Totem:** take `option-kinds` out of `CORE_UNSERVED` on `comanda/itodev/web` and redeploy it;
   the kiosks stop writing "sem X" as they reload.

The menu change (`MODI` to `INGM` on the 21 "Adicionais" groups) is safe at any point: no client
and no Core API code treats `INGM` differently from `MODI` today.

**Rolling the Core API back after step 3:** first put `option-kinds` back on the list and redeploy
the web app (the kiosks write "sem X" again as they reload; the waiter app does it by itself, since
the totals lose `removed`). Orders placed after step 3 and still open lose their "Sem:" on screen
while the older Core API runs (it drops the fields it does not know when reading their stored
bodies; the bodies keep them). Prefer fixing forward.

## 4. Constraints

- Kiosk rules (`.claude/rules/kiosk.md`): menu loaded once per journey and kept in memory; ARM
  board, so no new dependency and no heavy effects; yellow is a fill, never text.
- Shipping before the Core API serves something goes through a `CORE_UNSERVED` name
  (`.claude/rules/core-unserved.md`). The kiosk and the kitchen read it only when the page is drawn
  (`kiosk-gate.tsx`, `app/kitchen/page.tsx`), and nothing reloads an open screen, so two screens can
  disagree for a while after it changes.
- An order stores its response body when it is placed, so orders placed before the Core API deploy
  never get the new fields. The kitchen must read them as today.
- `specialNotes` holds at most 140 characters.
- The generated types (`lib/core-api.d.ts`) come from the contract.
- KISS.

## 5. Design

### 5.1 Kiosk basket ("Seu pedido", `components/kiosk/journey/basket-screen.tsx`)

```
Pizza (queijo, tomate e orégano)          R$ 18,00
Tradicional (22x9cm)
Com:
  + Azeitona   R$ 3,00
  + Milho      R$ 3,00
Sem:
  - Mussarela
  - Orégano
```

- `pickNames` (`lib/kiosk/basket.ts`) returns three lists: choices, extras (with the option's path
  and quantity, enough to find its price) and removed, following the rule of 3.3 but reading the
  menu and the line's picks, as today. It does not need the 2.4.0 fields, so it ships at once.
  Kept `INGR` options never appear (they already do not).
- The price of each extra is the matching option line's `total` in the line's priced unit
  (`lineUnits`), found by following the same path of option ids (the `CheckItem.modifiers` tree
  nests like the picks). It is the price for one unit of the product, as the line price is.
  R$ 0,00 shows as "R$ 0,00". While the totals are loading, the price keeps its space and is hidden,
  the way the line price does now.
- Labels: "Com:" / "Sem:"; English "With:" / "Without:" (`lib/kiosk/strings.ts`; "Sem:" exists as
  `basket.without`).
- `toOrderItems` already sends kept ingredients and each option line's `modifierType`, as the rule
  of 3.1 asks; that does not change.

### 5.2 The "sem X" kitchen note (`kitchenNote` in `lib/kiosk/basket.ts`)

- While the `CORE_UNSERVED` name of section 7 is listed, the kiosk keeps writing "sem X, sem Y" in
  `specialNotes`, as today.
- Once it is removed, the kiosk stops writing it: the Core API's `removed` carries the removals.

### 5.3 Contract file and mock

- Contract 2.4.0 is written and merged (COM-207, PR #155, `release/v0.11`): `contract/openapi.yaml`,
  `contract/README.md` and the regenerated `lib/core-api.d.ts`. Schema and field names: section 3.1.
- The mock (`apps/web/mock`) fills `modifierType` and `removed` on every `CheckItem` it returns, by
  the same rule as the Core API, so the kitchen and kiosk show the new layout in dev and in
  production. The Casa do Pastel seed (`mock/v2/seed-casa-do-pastel.ts`) marks its extras groups
  `INGM`.

### 5.4 Kitchen board (`lib/kitchen/order.ts` and `components/kitchen/*`)

```
Pizza (queijo, tomate e orégano)
Tradicional (22x9cm)
Com: Azeitona, Milho
Sem: Mussarela, Orégano      ← in the red highlight "Obs.:" uses today
```

- `kitchenLines` splits each line's options into choices, extras and removed, from `modifierType`
  and `removed`, at any depth. Kept `INGR` options are left out of the shown text; they stay in the
  "Acabou" list (`choices`) as today.
- **No gate.** The kitchen uses the new layout for every line that has the fields, whatever
  `CORE_UNSERVED` says. A gated kitchen could still be on the old layout (ignoring `removed`) when a
  kiosk that reloaded first has stopped writing the note, and the removal would vanish.
- **Older orders** (a line that fails the test of 3.3: no `modifierType` and no non-empty
  `removed` at any depth) show as today: all options in one list, plus "Obs.:".
- "Obs.:" shows whatever `specialNotes` holds. While the kiosk still writes "sem X", a line shows both
  "Sem:" and "Obs.: sem …"; that ends when the rollout ends (section 7).
- **Merging identical lines** stays as it is: the merge key already holds the full shape of the
  options (`order.ts`, `shape`), and kept ingredients are option lines, so "Pizza" and "Pizza sem
  Mussarela" stay apart. Keep kept ingredients in that shape even though they are no longer shown.
- No prices on the kitchen board.

## 6. Menu configuration (itodev)

- With the `modificar-cardapio` flow (snapshot backup, plan, apply, check, restore file): switch the
  21 `MODI` groups with `min` 0, all named "Adicionais", to `INGM`. Nothing else in them changes;
  they stay shared as they are. The 7 required `MODI` groups (Sabor ×3, Marca, Molho, Açúcar, Gelo)
  stay `MODI`.
- Safe in either order with the code (3.4).
- Note in the itodev configuration log: a new extras group must be created as "Ingredientes
  extras".
- The totem may need `sudo comanda-kiosk-clear-cache` to load the new menu.

## 7. Rollout

- A new `CORE_UNSERVED` name (for example `option-kinds`). While it is listed, the kiosk keeps
  writing the "sem X" note (5.2). Nothing else depends on it: the kiosk basket's "Com:" and "Sem:"
  read the menu and today's totals, and the kitchen follows the fields (5.4).
- Order across the three projects: section 3.4. Step 0: add the name to the `CORE_UNSERVED` of
  `comanda/itodev/web` now, keeping the rest of the list; the totem release (step 1) ships only
  after that, followed by a reload of every kitchen screen. Step 4 of 3.4: read the current
  `CORE_UNSERVED` of `comanda/itodev/web`, take out only `option-kinds`, set it and redeploy the
  web app.
- Between the Core API deploy and step 4, the kitchen shows "Sem:" and "Obs.: sem …" on kiosk
  lines. Accepted: repeated, never lost.
- Production runs on the mock with `CORE_UNSERVED` unset: the release switches it at once, and the
  mock serves the fields in that same release (5.3). Reload the kitchen screens before the kiosks
  are used (3.4 step 1).
- Any environment whose Core API is older keeps the name listed and behaves as today.

## 8. Approaches considered

### 8.1 Telling an extra from a choice (chosen: B, by Bruno)

- A. Infer it: an optional (`min` 0) `MODI` group is an extra. No menu change; breaks silently the
  day an optional choice ("Quer talheres?") exists.
- B. The existing `INGM` type for extras, set in the menu. Chosen.
- C. A new enum value (`MODI_ADD`). Contract and Core API change for the same result, outside
  MODELS.

### 8.2 How the kitchen and the paper learn each option's kind (chosen: 1, by Bruno)

1. The Core API marks the priced lines (`modifierType`, `removed`). Chosen.
2. The kitchen looks up the menu. A menu edit during service changes how an older order reads, and
   "Sem:" would be parsed back out of the note text.
3. Everything in `specialNotes`. Extras shown twice, 140-character limit.

## 9. Left to the builder

- The exact `CORE_UNSERVED` name.
- Kiosk typography and spacing of the "Com:" rows and where their price sits, within the kiosk
  rules and the "Sem:" list's current look.
- How `KitchenLine` is reshaped (it already has a `choices` field used by "Acabou").
- How the kitchen detects an older order.
- Ticket number (COM-…), branch off `master`, tests.

## 10. Calls made by Claude in the conversation (check them)

- Kept ingredients are hidden everywhere.
- `SURC` goes with the choices (no `SURC` group exists today).
- The kitchen shows no prices.
- The kitchen is not gated by `CORE_UNSERVED`; only the kiosk note is.
- Kiosk English labels "With:" / "Without:".
- "Sem:" in the kitchen uses the red highlight of today's "Obs.:".
