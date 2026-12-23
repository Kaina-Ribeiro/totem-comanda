# Kiosk adjustments: totem part (opening-screen preview, order-type layout, one cross-sell round, the line bill, a group on each size)

Date: 2026-12-11. Status: draft, waiting for approval. Updated the same day (sections 5.4 and 5.5):
on itodev the extras of the pastéis and the caldo de cana moved from the product to each size
(`a casa do pastel/configuracao-itodev-20261211.md`), so the bill reads a sized item's size as its
base and the size's own option lines as rows, and the back office edits the group of each size.
Repository: `totem-comanda` (`apps/web`). Companion documents: the contract change (2.4.1) at
`docs/specs/2026-12-11-kiosk-adjustments-contract-design.md`, the Core API at
`api/specs/2026-12-11-kiosk-adjustments-api-design.md` and the waiter app (no change) at
`comanda_app/docs/specs/2026-12-11-kiosk-adjustments-waiter-design.md`.

The look of sections 5.1, 5.2 and 5.4 was approved by Bruno on browser mockups (11 Dec 2026), kept in
`kiosk/.superpowers/brainstorm/33484-1796993330/content/` (`mock-v3.html`, `ordertype-headers.html`,
option A). Sizes below are real-screen pixels (1080×1920).

## 1. Intent

Bruno asked for four changes to the kiosk of A Casa do Pastel:

1. **Opening screen texts.** The owner must be able to edit every text of the opening screen in the
   back office, except "Toque para começar", and see a preview that updates while typing. Font and
   sizes do not change. What exists: Loja → "Tela de abertura" (COM-198, contract 2.2.0) already edits
   the cover photo, subtítulo, título and frase in PT and EN; "Nome da loja" is the name at the top;
   the button is fixed. On itodev the card is filled with nothing, so the kiosk shows its own texts.
   **The only new thing is the live preview.** The editing itself needs no code: fill the card.
2. **"Eat in or take away" screen.** A new layout, from the reference kiosk's default order-type page
   (`docs/specs/screens.md`, SCR-START-05, "cocoa" variant): a header, a centred title, two cards side
   by side. Bruno dropped the language button, the accessibility button and the loyalty banner from
   that reference ("copia só o layout"). The header is "only the name" (mockup option A).
3. **Only one round of cross-sell.** Today, adding a pastel offers "Que tal acompanhar?"; picking a
   sweet pastel there opens its item screen (it needs a flavour), and saving it offers a second
   cross-sell. That second round must not happen.
4. **The bill of a basket line.** "Seu pedido" shows "Parmegiana de carne R$ 45,90" with its extras,
   and the guest cannot tell the dish's price from what the extras add. The line must show the bill:
   the item, each extra, the item's total.
5. **A group on each size, in the back office** (added later the same day). An extra must cost more
   on the larger size (a Mussarela R$ 4,00 on the Tradicional, R$ 8,00 on the Grande). That needs no
   new field: each size links its own "Adicionais" group, and the Core API, the kiosk, the kitchen,
   the order paper and the waiter app already read a group under a size. itodev was configured that
   way by script (56 salty pastéis and the caldo de cana). The back office cannot show or edit a
   size's group, and saving a sized item today drops it (section 5.5).

## 2. Goals, non-goals, anti-goals

Goals:

- Loja: a preview of the opening screen beside the "Tela de abertura" card, updated on every
  keystroke and on picking a photo, in PT and EN, drawn by the same component as the kiosk.
- The order-type screen in the new layout, with "Como você quer seu pedido hoje?".
- A product added from the cross-sell sheet, directly or through the item screen, never opens another
  sheet. Taking a swap still leads to the cross-sell sheet, as today: the swap replaces the product
  just added, it does not add one, so that is still one round of cross-sell.
- Under each basket line that has extras (or priced choices), the bill: base row, "Com:" rows, a
  rule, the item's total. Every amount comes from `POST /v2/totals`.
- The item page of a sized item shows and edits the group of each size, and saving the page keeps it.

Non-goals:

- New editable texts or new store fields. The opening screen's texts are already all editable.
- Changing the opening screen's layout, fonts or sizes; making "Toque para começar" editable.
- On the order-type screen: a language button, an accessibility mode or button, a loyalty banner, a
  back button.
- The kitchen board, the success screen, the item screen's add button (`draftPrice`) and the QR menu.
- Any Core API change.
- A price per size on the extra itself (a new field). The group on each size does it with what exists.
- "Disponibilidade" for the twin extras (two "Mussarela" items, R$ 4,00 and R$ 8,00: when it runs
  out, the owner turns off both), and keeping the extras when the guest changes size on the kiosk
  (they are cleared, `dropNested`). Both go to `docs/backlog-pending.md`.

Anti-goals:

- The kiosk computing a price (adding, subtracting or multiplying amounts) to draw the bill.
- A preview that differs from the kiosk (another component, other fonts), so the owner sees a title
  that fits in the preview and breaks differently on the totem.
- Losing the cross-sell of the next product the guest picks from the menu.
- The kiosk waiting forever on the order-type screen now that it has no back button (the idle guard
  already covers the `orderType` phase: keep it).
- A back-office save that changes what the owner did not touch: saving a pastel's description must
  not take the extras off its sizes.

## 3. Contract

Contract **2.4.1**, description only: `CheckItem.price` is the unit price of the line's own entity,
without its options; `0` on a `SIZED_ITEM`; a line's `total` = (`price` + Σ option lines' `total`) ×
`quantity`. Details in the contract document. The Core API and the mock already behave this way, so
the bill needs no `CORE_UNSERVED` name and ships in any order.

## 4. Constraints

- Kiosk rules (`.claude/rules/kiosk.md`): yellow (`accent`) is a fill, never text; no heavy shadows
  in animation; CSS transitions only; keep the `/kiosk` bundle in check (`npm run analyze`).
- The attract screen is a Server Component on the kiosk (`AttractScreen`, rendered per language in
  `kiosk-gate.tsx`); it has no server-only code (`next/image` and a static `hero.jpg` import), so a
  client component can render it too.
- `.kiosk-stage` (`globals.css`) carries both the kiosk's colour tokens and a `scale` that fits the
  1080×1920 stage to the window. The preview needs the tokens without that window-based scale.
- Kiosk fonts (Baloo 2, Nunito) are loaded only in `app/kiosk/layout.tsx`; the back office has
  Fraunces and Manrope.
- The "Tela de abertura" card shows only when `isServed("attract")`.
- No new production dependency without Kai.
- Release flow: branch from the open release line (`release/v0.12` today), `COM-n` ticket.

## 5. Design

### 5.1 Live preview in Loja (`app/admin/(panel)/loja/page.tsx`)

What the owner sees (approved mockup, tab 1):

```
┌ Loja ─────────────────────────────┐   Prévia do totem
│ Nome da loja [A Casa do Pastel]   │   [Português | English]
│ Logo [arquivo]                    │   ┌──────────┐
├ Tela de abertura ─────────────────┤   │  kiosk   │  1080×1920 drawn small
│ Foto da capa [arquivo]            │   │  opening │  (about 346×614)
│ Subtítulo PT / EN                 │   │  screen  │
│ Título PT / EN                    │   └──────────┘
│ Frase PT / EN                     │   "Mesmo desenho do totem…"
└───────────────────────────────────┘
```

- The preview renders the kiosk's own `AttractScreen` (same props: `brand`, `logo`, `attract`,
  `language`) inside a 1080×1920 box scaled down with a CSS transform, with the kiosk tokens and the
  kiosk fonts. Whatever the kiosk would draw is what the preview draws: `attractContent()` fallbacks,
  line breaks of the title (`\n`), `text-balance`.
- It reads the form as the owner edits it, without saving: "Nome da loja", the logo (a newly picked
  file shown from a local object URL; "Tirar o logo" hides it), the cover photo (same, with "Tirar a
  foto"), "Voltar ao padrão" (the kiosk's own photo and texts), and the six texts. An empty field
  shows the kiosk's text, as the kiosk does. Updates on every keystroke; no server call.
- A PT/EN switch above it picks the `language` prop. Both are always offered (the owner may fill
  the English before turning English on).
- The language pill drawn on the kiosk's opening screen (`LanguageButton`, in `kiosk-journey.tsx`,
  not in `AttractScreen`): shown in the preview when "Oferecer inglês" is checked, as on the kiosk.
- Where it sits: beside the form on a wide screen, sticky while the form scrolls; under the "Tela de
  abertura" card on a phone. Only when the card itself is shown (`isServed("attract")`).
- The saved texts and the save action do not change.
- The texts' fallback stays in one place (`attractContent`); the preview must not reimplement it.

### 5.2 Order-type screen (`components/kiosk/journey/order-type-screen.tsx`)

Approved mockup (`ordertype-headers.html`, option A):

```
┌──────────────────────────────────────────┐
│                                          │
│            A Casa do Pastel              │  logo when the store has one, else the name
│        Pastéis, lanches e salgados       │  the opening screen's subtítulo
│                 ▬▬▬                      │  short yellow bar
│                                          │
│     Como você quer seu pedido hoje?      │  56 px, centred
│                                          │
│   ┌──────────────┐    ┌──────────────┐   │
│   │   ( icon )   │    │   ( icon )   │   │  icon area 280×280
│   │  Comer aqui  │    │  Para levar  │   │  label 44 px, weight 800
│   └──────────────┘    └──────────────┘   │  gap 80, corners 40, shadow
│                                          │
│                                          │  no footer, no back button
└──────────────────────────────────────────┘
```

- Background `ground`. Header: top padding about 150 px; the store's logo (as the opening screen
  draws it, `object-contain`) or, without a logo, the store name in the display font (about 72 px,
  semibold); under it the opening screen's subtítulo for the current language (`attractContent(...)
  .tagline`, so the owner's text or the kiosk's own), about 32 px, `muted`; then a 120×12 px rounded
  bar in `accent`.
- Title: `orderType.title`, display font, 56 px, semibold, centred.
- Cards: two, side by side, 80 px apart, each about 416 px wide (the screen's width less the 84 px
  side margins and the gap, halved); `surface`, 40 px corners, a soft static shadow (about
  `0 14px 40px rgb(0 0 0 / 10%)`). Inside, centred: a 280×280 icon area (a `wheat` circle with the
  existing `Cup` / `Bag` line icons in `detail`, about 170 px) and the label in the display font, 44 px,
  weight 800, `ink`. The whole card is the button; the press feedback stays cheap (the current
  `active:scale` is fine; nothing that animates the shadow).
- Title and cards sit centred in the space under the header.
- Removed: the "Início" button and the `onCancel` prop. The idle guard (`IDLE_PHASES` has `orderType`)
  takes an abandoned screen back to the start.
- Kept: the 400 ms tap guard (`ORDER_TYPE_TAP_GUARD_MS`), the `onPick` flow, the loading overlay
  while the menu loads.
- Strings (`lib/kiosk/strings.ts`): `orderType.title` "Como você quer seu pedido hoje?" / "What
  service would you like today?"; `orderType.dineIn` "Comer aqui" / "Eat In"; `orderType.takeOut`
  "Para levar" / "Take Away". The pill's own strings (`menu.dineIn`, `menu.takeOut`) do not change.
- The screen needs the store's name, logo and subtítulo, which today reach only `AttractScreen`
  (`kiosk-gate.tsx`). How they reach `OrderTypeScreen` is the builder's call.
- Update `.claude/rules/kiosk.md` ("Take-out on the journey": the screen's title and layout).

### 5.3 One round of cross-sell (`components/kiosk/journey/journey-state.ts`)

Rule: an add from the menu (or the item screen opened from the menu) may show the swap sheet, then the
cross-sell sheet, as today. A product added from the cross-sell sheet never shows a sheet:

- `crossSellAccepted` (products with no choice, added straight from the sheet): already shows none.
- The sheet's "Escolher" opens the item screen (`onChoose` → `openItem`): the journey must remember
  that this item came from an offer (for example a flag on `Journey.item`), and `saveItem` of a new
  line from there must not call `withOffer`.
- The swap that needs a choice already reopens the item screen with `editGuid`, and saving an edit
  shows no sheet: unchanged.
- Closing that item screen without saving goes back to the menu with no sheet (as today).

Alternatives dropped: "one sheet per journey" kills the cross-sell of the next pastel picked from the
menu; "never offer a product already offered" does not catch the sweet pastel, which was never
offered before. Removing the sweet pastels' `crossSellIds` in the menu would hide the bug and lose
their own cross-sell when picked from the menu.

Tests in `journey-state.test.ts`: menu add → sheet; "Escolher" → item → save → no sheet; a later menu
add → sheet again.

### 5.4 The bill of a basket line (`components/kiosk/journey/basket-screen.tsx`, `lib/kiosk/basket.ts`)

Approved mockup (`mock-v3.html`, tab 4, option A):

```
[photo] Parmegiana de carne
        Sem: Molho
        Parmegiana de carne          R$ 36,90    ← product line `price`
        Com:
          + Feijão (cortesia)        R$  0,00    ← option line `total`
          + Ovo                      R$  5,00
          + Cebola                   R$  4,00
        ─────────────────────────────────────
        Total do item                R$ 45,90    ← product line `total` (one unit)
        Editar  Remover                [− 1 +]

[photo] Carne
        Grande (30x12cm)             R$ 22,00    ← the size's option line `price` (not `total`: 30,00)
        Com:
          + Mussarela                R$  8,00    ← option line under the size, its `total`
        ─────────────────────────────────────
        Total de cada                R$ 30,00
                                 2 × R$ 30,00    ← quantity > 1, as today's "basket.unit"
        Editar  Remover                [− 2 +]
```

The Core API's priced unit for that pastel (itodev since 11 Dec 2026: the extras hang from the size):

```
Carne                    price  0,00   total 30,00
└─ Grande (30x12cm)      price 22,00   total 30,00   ← the size's total includes its extras
   └─ Mussarela (INGM)   price  8,00   total  8,00
```

Rows, from the line's priced unit (`lineUnits`, the first `CheckItem` of the line) and the menu:

1. **Base row.** The product's name and the product line's `price`. For a `SIZED_ITEM` (its `price`
   is `0`), the base row is the size instead: the size's name and its option line's **`price`**, never
   its `total`, which also holds the options under the size (the pastéis' and the caldo's extras).
   The size's own option lines then count as option lines of the product for rows 2 and 3. The size
   line's `quantity` is always 1 (one size per unit).
2. **Priced choices.** Any other non-`INGM` option line with a `total` above zero (a choice that costs
   extra), as a "+" row with that `total`. None exists on itodev today (every `MODI` option is free).
3. **"Com:"** and one "+" row per `INGM` extra with its option line's `total` (today's `extraPrice`,
   which follows the extra's path, so an extra under the size is found; R$ 0,00 included; "2× Bacon"
   for quantity 2).
4. A rule, then **"Total do item"** (quantity 1) or **"Total de cada"** (quantity > 1) with the product
   line's `total`. With quantity > 1, a muted row under it: "{n} × {price}" (`basket.unit`), as the
   top-right price shows today. No multiplication.

Around the bill:

- The name row has no price any more when the bill is shown.
- Free choices (non-`INGM`, `total` 0, not the size) stay on the choices line under the name, as
  today.
- "Sem:" moves up under the name, on one line, comma-separated ("Sem: Molho, Orégano"): it has no
  price. This applies to every line, with or without a bill, so one basket never mixes two styles.
- The bill is shown only when it has a row besides the base (an extra or a priced choice). Otherwise
  the line looks as today (price at the top right, the size on the choices line), except for the
  inline "Sem:".
- Amounts are right-aligned in one column, tabular figures; the base row and the total in `ink`, the
  "+" rows `muted`, the total bold. While the Core prices the basket, every amount behaves as the line
  price does today: it keeps the last priced value (`lastLineUnits`) and is hidden, keeping its space,
  only when the line was never priced. A line short of a required choice keeps today's "Escolha:"
  look (no bill: it is not priced).
- Option lines are read at the top level of the unit (`CheckItem.modifiers`) and, on a `SIZED_ITEM`,
  one level down, under the size (the size's `modifiers`, row 1). Every other row's `total` already
  holds what is nested under it, so the rows add up to the total by contract: size `price` + the
  `total` of each option line under the size + the `total` of each other option line of the product
  = the product line's `total`. Today no other priced option has nested options; if one ever does,
  its nested picks are named inside its row, without amounts of their own.
- Tests in `basket-screen.test.tsx`: a sized item with an extra under the size (Grande R$ 22,00 +
  Mussarela R$ 8,00 = R$ 30,00, the base row reads R$ 22,00), and one with a free required choice on
  the product (caldo de cana 500 ml + Com gelo + Limão under the size).
- New strings: "Total do item" / "Item total", "Total de cada" / "Each". "Com:" / "Sem:" exist
  (`basket.with`, `basket.without`).
- The kitchen board and the order paper keep the COM-208 layout; only "Seu pedido" changes.

### 5.5 A group on each size, in the back office (`app/admin/(panel)/itens/item-form.tsx`, `components/admin/option-rows.tsx`, `lib/admin/catalogue-form.ts`)

How itodev is set up since 11 Dec 2026 (`a casa do pastel/configuracao-itodev-20261211.md`): a pastel
(`SIZED_ITEM`) links its sizes, its picture and its removable ingredients (`INGR`), but no longer its
"Adicionais" (`INGM`). Each size links one group: the Tradicional the group of today (X, extras at
R$ 4,00), the Grande its twin `X-grande` (the same extras, as separate items at R$ 8,00). The caldo
de cana does the same with 300 ml and 500 ml. MODELS lets an `ITEM` link `MODIFIERS`, and every
reader already follows it: the Core API prices it (`BasketPricer.priceUnit` is recursive), the kiosk
shows it under the picked size (`menu-graph.ts` gives every option its `groups`), and the kitchen, the
order paper and the waiter app walk nested lines.

**The bug today: saving a sized item drops its sizes' groups.** The item page always posts the size
rows (the `sizes` marker sits in "Básico", and every tab stays mounted). In `mode="sizes"`,
`OptionRows` renders no `nested` field (the "Abre outro grupo" select is for `mode="options"` only),
and `readOptionRows` reads a missing `nested` as "none": it rebuilds the size without its first
`MODIFIERS` link. `optionsPart` sees the size changed and PUTs it. So saving anything on a pastel's
page (its description, photo, a badge) takes the extras off both sizes, and the kiosk stops offering
them. Until this ships, nobody saves a pastel or the caldo de cana in the back office on itodev; if it
happens, the sizes are re-linked by script.

The change:

1. **Each size row shows its group.** In "Tamanhos", every size row gets the select that option rows
   already have (`${p}nested`), labelled "Grupo deste tamanho", with "Nenhum" first. `item-form.tsx`
   passes the catalogue's `MODIFIERS` groups to `OptionRows` (it passes none today). The reader does
   not change: `readOptionRows` already reads `nested` as the size's first `MODIFIERS` link and keeps
   the others (`extraGroups`). With the field posted, a save keeps the group, which fixes the bug.
2. **Same-named groups can be told apart.** On itodev 30 groups are called "Adicionais". Each choice of
   the select (size rows and option rows alike) reads the group's name, then its options in order, then
   their price when all cost the same: "Adicionais · Azeitona, Tomate, Milho, Mussarela, Purê,
   Catupiry, Bacon · R$ 8,00". Groups stay sorted by that label.
3. **A hint under the "Tamanhos" title:** "Adicional com preço diferente em cada tamanho: crie um grupo
   para cada tamanho e escolha-o na linha do tamanho. Um grupo em Grupos de opções vale para todos os
   tamanhos, com o mesmo preço." "Grupos de opções" of a sized item does not change: a group linked
   there is offered with every size at one price (the sweet pastels have none; the caldo keeps
   "Gelo" there).

The owner's work with it:

- A new pastel with extras: create it "Com tamanhos" with its two sizes, then pick in each size row
  the group (Tradicional → "Adicionais · … · R$ 4,00", Grande → "Adicionais · … · R$ 8,00").
- The price of an extra on the Grande: open the R$ 8,00 "Mussarela" (from its group or the item list)
  and change it. It changes on every pastel, as the R$ 4,00 one does today.
- A new extra by size: create it twice (R$ 4,00 and R$ 8,00) and put each in its groups.

Tests in `catalogue-form.test.ts`:

- A sized item's form whose size rows post `nested` keeps each size's group, and changing the select
  changes it.
- Regression: saving a sized item with nothing changed in "Tamanhos" (rows as `OptionRows` renders
  them for sizes with a group) gives `optionsPart(...) === null`, so no size is PUT.
- `reference-menu.test.ts` keeps passing (its sizes have no group).

### 5.6 Contract file and mock

- Contract 2.4.1 (contract document): `contract/openapi.yaml`, `contract/README.md`, regenerated
  `lib/core-api.d.ts`.
- The mock already returns `price` as the own price (`mock/v2/pricing.ts`, `ownPriceCents`): nothing to
  change; a mock test pinning it is welcome.

## 6. Rollout

- No `CORE_UNSERVED` name: the bill reads fields every Core API and the mock already return; the
  other three changes are front end only.
- itodev gets each rc by itself. The totem may need `sudo comanda-kiosk-clear-cache` to load the new
  bundle.
- Production (the mock) takes the same release with nothing to switch.
- The group on each size (5.5) goes in a fix PR of its own, ahead of the rest, because the bug loses
  menu data on itodev today. It needs no contract change and no `CORE_UNSERVED` name.
- Opening screen texts: once the preview ships (or before, without it), the owner fills Loja → "Tela
  de abertura" on itodev; today the kiosk shows its own texts.

## 7. Approaches considered

### 7.1 The preview (chosen: A, by Bruno on the mockup)

- **A. The kiosk's `AttractScreen`, scaled, beside the form.** Exact look, no server call. Chosen.
- B. An iframe of the kiosk page in a preview mode, fed by messages. Same fidelity, more parts (a route
  behind the owner's login, messaging), no gain.
- C. A simplified drawing in back-office style. Cheap, but it does not show where the 150 px title
  breaks, which is the point of the preview.

### 7.2 The bill (chosen: A, by Bruno)

- **A. Show the Core's numbers as they come, and describe `CheckItem.price` in the contract.** Chosen.
- B. A new field computed by the Core API. Core API code, `CORE_UNSERVED` and a deploy order for a
  number the kiosk can already lay out.
- C. The kiosk computes "total minus extras". Breaks the price rule.

Layout: A (the bill with the total at the bottom) was chosen over B (total at the top right as today,
plus a "Preço do prato" row).

### 7.3 Order-type header (chosen: A "Só o nome", by Bruno)

A full-width strip of the cover photo with the name was shown first and turned down. Then four
options: only the name (chosen), a yellow band, a red "storefront" band with a string of lights, the
pastel photo in a rounded card.

### 7.4 Cross-sell

One way: remember that the item came from an offer. Alternatives and why they fail: section 5.3.

### 7.5 Extras priced by size (chosen: A, by Bruno, after a test on the pastel de Carne)

- **A. A group on each size, with twin extras at the larger size's price.** No contract, Core API or
  waiter app change; the back office only needs 5.5. Costs: twin extras and groups in the catalogue.
  Chosen, and already applied on itodev.
- B. A price per size on the extra (a size code on each size, a price list on each extra). One
  "Mussarela" with "Tradicional R$ 4,00 / Grande R$ 8,00"; but a contract change, Core API pricing,
  the kiosk's and the waiter app's display prices, and two new back-office fields.
- C. A multiplier on the size ("extras × 2"). One field, but every extra must follow the same factor,
  and the contract's `factor` is a POS pass-through, not a price rule.

In 5.5, one select per size was chosen over a link list per size (several groups, ↑↓, instant save):
every size has one group today, and the reader already keeps a second one if a script adds it.

## 8. Left to the builder

- How the preview reads the form (controlled fields or listening to the form's input events) and how
  it gets the kiosk tokens and fonts without `.kiosk-stage`'s window scale.
- The preview's exact size and breakpoints.
- How the store's name, logo and subtítulo reach `OrderTypeScreen`.
- Exact spacing and the icon size inside the 280 px area, within the mockup.
- The flag name for "opened from an offer".
- Bill typography details within the mockup.
- How a long group label is cut in the select (5.5), and the price wording when a group's options
  cost different amounts.
- Ticket numbers (next free after COM-212), branches off `release/v0.12`, how the four changes split
  into PRs, tests.

## 9. Calls made by Claude in the conversation (check them)

- The header of the order-type screen shows the opening screen's subtítulo under the name, and the
  logo instead of the name when the store has one.
- The icon area is a light-yellow (`wheat`) circle with the red line icons; both cards white.
- English labels capitalised as in the reference: "Eat In", "Take Away".
- The preview always offers PT and EN; the language pill shows only when English is offered.
- "Sem:" moves under the name, inline, on every line (with or without a bill).
- Taking a swap still leads to the cross-sell sheet (one round); only the cross-sell sheet's own adds
  stop further sheets.
- Bill amounts follow today's line price while re-pricing (last value kept; hidden only before the
  first pricing).
- With quantity > 1 the total row reads "Total de cada", followed by "{n} × {price}".
- A line with no extras and no priced choice keeps today's look (no bill).
- A sized item's base row is the size's `price`, and the size's own option lines are read as rows of
  the product (11 Dec 2026, after the extras moved under the sizes on itodev).
- One group per size, in a select labelled "Grupo deste tamanho", not a link list (5.5).
- Group labels in the selects carry the options and their price, so the 30 "Adicionais" can be told
  apart, instead of asking the owner to rename groups (the name is what the guest reads).
- The size fix ships in its own PR, ahead of the other four changes.
- Twin extras' availability and keeping extras on a size change stay out (backlog).
- Priced choices (none today) go in the bill as "+" rows.
