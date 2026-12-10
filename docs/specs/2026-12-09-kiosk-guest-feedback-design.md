# Kiosk guest feedback: menu, item, basket and cross-sell

Date: 2026-12-09. Status: approved by Kai and built in COM-205 (10 Dec 2026), as one PR; section 9
lists what changed while building. Repository: `totem-comanda` (`apps/web`) only.
Builds on what shipped in v0.10 (`master`), including
`docs/specs/2026-12-09-casa-do-pastel-totem-comanda-design.md`; it reverses two of that design's
choices (red rail dots, a description line on the menu card).

## 1. Intent

A Casa do Pastel used the kiosk with its real menu and sent a list of things that confuse guests or
slow them down. All of them are on the guest's screens: the menu, the item screen, "Seu pedido" and
the "Que tal acompanhar?" sheet. The goal is a kiosk a guest reads at a glance, standing half a metre
away, with no wrong reading of what they ordered or what it costs.

## 2. Goals, non-goals, anti-goals

Goals, one per request:

1. **Rail dots** are yellow, not red.
2. **"A partir de"** shows only when the price really varies. A canned soda whose flavours all cost
   R$ 7,00 shows "R$ 7,00".
3. **Descriptions** show only on the item screen, not on the menu card.
4. **Live price on the item screen**, under "Adicionar ao pedido": it starts at the lowest price
   ("A partir de R$ 13,00"), and moves with every choice (Grande: R$ 26,00; plus Azeitona:
   R$ 29,00).
5. **Bigger prices inside the choice squares.**
6. **"Toque se deseja retirar"** replaces "Toque para tirar".
7. **Yellow squares only for a required single choice** (min 1, max 1). Every other group is a
   list. Example: the egg on "Pão com manteiga" becomes a row in a list.
8. **"Seu pedido" hides the coupon row.**
9. **"Seu pedido" gets a "Selecionar mais itens" button** next to "Escolher como pagar".
10. **"Seu pedido" line summary:** sizes, flavours and extras on one line as today; ingredients taken
    out go on their own lines under "Sem:".
11. **"Com"/"Sem" capitalised at the start of a phrase**, and the ingredient after it in lower case
    ("Sem tomate").
12. **Back to the menu lands where the guest was**, not at the top of the list.
13. **Cross-sell quantities:** the guest can take any number of the same drink (two pastéis, two
    sodas).

Non-goals:

- The kitchen board and the order paper. The note the kitchen reads stays "sem Tomate"
  (`toOrderItems`, pt-BR); changing it is a separate request.
- Contract, mock and Core API changes. None is needed.
- A "Com:" block in the basket summary. It was proposed and dropped by the owner.
- Removing the coupon feature. Only its row on "Seu pedido" goes.
- The back office.

Anti-goals:

- The amount charged changes source. Basket line prices, the discount and the total keep coming from
  the Core API (`POST /v2/totals`); the guest still sees the Core's total on "Seu pedido" before
  paying.
- A server call per tap on the item screen, or anything that makes taps feel slower on the ARM board.

## 3. Constraints

- **Pilot SPEC 4.2 changes** (decided by the partners, 9 Dec 2026). Today it says "The front end
  never adds, subtracts or multiplies prices". The new rule: the kiosk may add the menu's option
  prices to show the price of the item being built, display only; every amount charged comes from
  the Core API. Kai is told in the PR.
- The contract does not change. `displayPrice` is still computed by the Core API and the front end
  never computes it; the kiosk only decides whether to put "A partir de" before it.
- Kiosk rules (`.claude/rules/kiosk.md`): yellow (`accent`) is a fill, never a text colour; CSS
  only, no new dependency; keep client code small.
- Release flow: v0.10 is in prod and no release line is open. `release/v0.11` must be cut
  (Actions → Release → `cut-release`) before this work can branch. The next ticket is COM-205.

## 4. Approaches (who does the price arithmetic on screen)

1. **The kiosk adds prices for display, as the Electron kiosk does**
   (`ProductItemOverlay.getTotalItemPrice`: price plus options, times quantity). It is instant on the
   board, front end only, and needs no contract change. It changes SPEC 4.2. In a rare case the
   number on the item screen could differ from the Core's line price; the basket shows the Core's.
2. **The Core API does the arithmetic.** A new stateless endpoint prices one line (contract 2.4.0,
   Core, mock, kiosk), called about 300 ms after each tap, and `GuestMenuBuilder` stops sending
   `displayPrice` when every choice costs the same. The rule stays intact and the number is always
   exact. But it touches the contract and both sides, and the price lags half a second to a second
   on the board.
3. **`POST /v2/totals` with a one-line basket.** Dropped: every tap would store a stray basket in the
   Core.

**Chosen: 1** (the owner). It responds instantly, matches what the shop knows from the Electron
kiosk, and the Core still decides what is charged.

## 5. Design

### 5.1 Price helpers (`lib/kiosk/builder.ts` or a new `lib/kiosk/display-price.ts`)

Both are display only, and say so in their doc comment with a pointer to SPEC 4.2.

- **`draftPrice(product, draft): { amount: number; from: boolean }`.** It mirrors the Core's
  `BasketPricer`: one unit is the product's `price` plus, for every pick, the option's `price` times
  its quantity, nested picks included. The result is the unit price times `draft.quantity`. Defaults
  are charged like any pick, as the Core does. Every required group the guest has not filled yet
  (top level, or nested under a picked option) counts its cheapest options up to `min`, so the price
  starts at the lowest possible and only goes up. `from` is `!canAdd(product, draft) && !priceIsFixed(product)`:
  true while a required choice is missing and the price can still vary. Sum in integer cents and divide at the end, so
  there are no float errors (`0.1 + 0.2`).
- **`priceIsFixed(product): boolean`.** True when every top-level required group (`min >= 1`, the
  `SIZE` group included) has all its options at the same price. These are the groups the Core's
  `displayPrice` walks. Unavailable options count too, as in the Core.
- **`productPrice(product, strings)`** (`menu-screen.tsx`, also used by the item screen header and
  the cross-sell sheet): with `displayPrice` null, the product's `price` as today. With
  `displayPrice` set and `priceIsFixed`, just `formatMoney(displayPrice)`. Otherwise
  "A partir de R$ X", as today.

### 5.2 Menu screen (`menu-screen.tsx`)

- **Rail dot.** `bg-accent` on an unselected category. On the selected category, whose button is
  already yellow, the dot is `bg-on-accent` (dark), so it does not disappear.
- **Card.** The description line under the name goes. The name, the price (now through the new
  `productPrice`) and the + stay. The card loses the extra height it gained in v0.10.
- **Scroll memory (goal 12).** `MenuScreen` unmounts when an item or the basket opens, so today it
  comes back at the top. `KioskJourney` keeps a ref, outside reducer state so no re-render:
  `{ path: string, contentTop: number, railTop: number }`. `MenuScreen` writes it on scroll, which
  is only an assignment. On mount, with `useLayoutEffect` so there is no flash at the top, it
  restores both positions when the path matches the journey's `sectionPath`. The existing reset to
  the top runs only when the section changes while the screen is open (a category, a tile,
  "Voltar"), not on mount. The memory clears when the journey ends (success, cancel, idle reset).
  Cells have a fixed height, so the restored position does not move while photos load.
- **Ways back.** The memory covers every way back: the item screen's back button and add (the
  cross-sell sheet then opens over the restored menu), "Cardápio" on the basket, and the new
  "Selecionar mais itens".

### 5.3 Item screen (`item-screen.tsx`)

- **Live price.** The yellow button gets two centred lines: the label ("Adicionar ao pedido" or
  "Atualizar pedido", 45 px bold) and, under it, `draftPrice` (about 39 px, semibold): "A partir de
  R$ 13,00" while `from`, else "R$ 29,00". It updates on every pick and on the quantity stepper.
  While the button is disabled, the price must stay readable: use a lighter fill (`wheat`) instead
  of halving the opacity. It fits the 162 px button.

  ```
  ┌────────────┐ ┌──────────────────────────────┐
  │  −   1   + │ │     Adicionar ao pedido      │
  │            │ │      A partir de R$ 13,00     │
  └────────────┘ └──────────────────────────────┘
  ```

- **Header.** The price next to the name stays, through the new `productPrice`. The description
  stays at 42 px `ink`.
- **Squares vs list (goal 7).** Squares (`chips`) only when `group.min === 1 && group.max === 1`
  and the group is not `INGR`. Any other group (optional single choice, multi-choice, extras with a
  stepper) is the list with checkboxes or steppers. An optional single choice in a list keeps the
  builder's behaviour: tapping another option replaces the first, and tapping the chosen one clears
  it. `groupHint` is unchanged.
- **Price in the squares.** 31 px bold, the same size as the option name, at full opacity (today
  25.5 px semibold at 80%). The squares grow as needed.
- **Ingredient rows.** The group hint reads "Toque se deseja retirar". An unticked ingredient shows
  "Sem tomate": the string becomes `"Sem {name}"` (en `"No {name}"`), with the name's first letter
  lower-cased by the code (`toLocaleLowerCase`). A brand name ("Catupiry") is lower-cased as well;
  accepted.

### 5.4 "Seu pedido" (`basket-screen.tsx`, `lib/kiosk/basket.ts`)

- **Coupon.** The coupon row is no longer passed as `extras`, so it does not render. The coupon
  sheet, its actions and its journey state stay, to bring it back later with one change.
- **Footer.** Two buttons side by side, equal width, both `h-button`. On the left, "Selecionar mais
  itens", secondary: white (`surface`) fill, dark text, always enabled. It goes back to the menu, the
  same as "Cardápio" in the header, which stays. On the right, "Escolher como pagar", yellow, with
  today's enabling rule. The text is about 38 px, so both labels fit on one line at 1080 px.
- **Line summary.** `pickNames` splits into `{ picks: string[]; removed: string[] }`. `picks` is
  today's list without the ingredients taken out ("2× Queijo", sizes, flavours, extras, nested
  picks in order). `removed` holds the names of default ingredients taken out, at any depth, in menu
  order and with the menu's capitalisation. Rendered:

  ```
  Pastel de frango com queijo          R$ 29,00
  Grande, Azeitona
  Sem:
    - Cebola
    - Tomate
  ```

  The picks line shows only when there are picks, and "Sem:" only when something was taken out.
  There is no blank line between them. The text is 29.5 px `muted` as today, with "Sem:" in bold.

### 5.5 "Que tal acompanhar?" (`cross-sell-sheet.tsx`)

- `picked: string[]` becomes `quantities: Record<string, number>`.
- A product that needs no choice: the first tap on the card sets it to 1, with today's selected
  look. From 1 up, the card shows a stepper (− n +, 66 px buttons, `item.less`/`item.more` labels)
  in place of its price row, and the photo's check badge shows the count. "−" at 1 takes it back to
  0. There is no upper limit; the Core's `BASKET_ITEM_LIMIT_EXCEEDED` still applies in the basket.
  The stepper buttons are siblings laid over the card, not inside its button, like the menu card's
  +.
- A product that needs a choice still opens the item screen, which has its own quantity.
- Accept adds one line per product with `quantity: n` (`draftToLine` from a draft with that
  quantity). `addLine` already merges it with an equal line in the basket.
- The accept button stays disabled until at least one unit is picked.

### 5.6 Strings (`strings.ts`, pt-BR and en)

| Key | pt-BR | en |
|---|---|---|
| `item.ingredients` (changed) | Toque se deseja retirar | Tap any you'd like removed |
| `item.without` (changed) | Sem {name} | No {name} |
| `basket.without` (new) | Sem: | Without: |
| `basket.more` (new) | Selecionar mais itens | Add more items |

`menu.from` is reused for the item screen's "A partir de".

### 5.7 Docs

- `docs/pilot-v2/SPEC.md` 4.2: the new rule (section 3), and "the kiosk drops 'From' when every
  required choice costs the same".
- `CLAUDE.md` (the commands comment "The kiosk never adds prices") and the code comments that
  repeat the old rule (`item-screen.tsx`, `kiosk-journey.tsx`).
- `docs/backlog-pending.md`, if it lists any of these items.
- `docs/plans/pilot-v2-phase-2.md` is history and stays as it is.

### 5.8 Tests (vitest, the project's style)

- `draftPrice`: plain item; size; extras with quantities; nested picks; quantity × 2; a required
  group not filled counts its cheapest (`from` true), then `from` false once filled; defaults
  charged; cents exact (0.1 + 0.2).
- `priceIsFixed` and `productPrice`: same-price flavours give a plain price; different sizes give
  "A partir de"; no `displayPrice` gives the plain price.
- Item screen: the button shows "A partir de R$ X", then the price after a size and an extra; it
  replaces "the button carries no total". An optional single group renders as a list; a required
  single group as squares. "Sem tomate". The new hint text.
- Menu: dot classes (yellow unselected, dark on the selected); no description on the card; the
  scroll position is restored after item → back and basket → "Selecionar mais itens", and is at the
  top after another category or a new journey.
- Basket: no coupon row; the "Selecionar mais itens" button calls back; the summary with picks only,
  with removed only, and with both.
- Cross-sell: tap gives 1, + gives 2, − at 1 gives 0; accept sends one line with quantity 2.

## 6. Order of work

1. Cut `release/v0.11` (needs confirmation; it runs a workflow).
2. Build on branches from it. A natural split is three PRs, each with its own `COM-n`: menu and
   item screen (5.1 to 5.3, plus SPEC 4.2), basket and cross-sell (5.4, 5.5), scroll memory (5.2's
   last two bullets). One PR is fine too.
3. Run `npm run typecheck && npm run lint && npm test`; CI runs only the first two.

## 7. Left to the builder

- Exact sizes, spacing and colours within the kiosk look, where this document gives "about".
- Where the price helpers live, and the names of helpers and props.
- How the scroll memory is passed to `MenuScreen` (a ref object or two callbacks).
- The exact look of the cross-sell stepper on the card.

## 8. Calls made without the owner (check these)

- Dark dot on the selected (yellow) category.
- The live price inside the yellow button, as a second line, times the quantity, with "A partir de"
  until required choices are made.
- The price next to the name on the item screen stays.
- A lighter fill instead of half opacity for the disabled add button.
- "Cardápio" in the basket header stays next to the new button.
- The kitchen note stays "sem Tomate".
- The English strings.

## 9. Changes while building (COM-205, 10 Dec 2026)

- **One PR**, not three: everything was built together, and the split only touched the same files.
- **A sized item's own price counts as zero** in `draftPrice`, as in the Core (`PricingMenu`) and the
  mock (`ownPriceCents`); the kiosk's `product.price` is the raw price.
- **A required group not filled yet counts its cheapest available option**, so the start price is
  one the guest can get. The header's "A partir de" is the Core's `displayPrice`, which counts sold-out
  options and, for a sized item, looks at the sizes only; in those rare cases the two can differ.
- **`priceIsFixed` is stricter than the Core's walk** (for a sized item it checks every required
  group, the Core only the sizes): when unsure, it keeps "A partir de", which is still true.
- **The scroll memory is a `scrollRef` prop** (`MenuScroll`), cleared when the journey is back on
  the attract screen. The section reset skips the first render, so a remount keeps the place.
- **The coupon row is behind `COUPON_ON_BASKET = false`** in `kiosk-journey.tsx`.
- **Demo data in the mock** (`seed-casa-do-pastel.ts`, invented): the frango pastel in sizes (R$ 13 /
  R$ 26) with extras (Azeitona, Catupiry) and ingredients (Cebola, Tomate), the pizza slice with a
  required flavour that costs the same in every flavour, the X-Salada with an optional egg and
  ingredients, and croquete plus caldo de cana as the pastel's cross-sell. The seed had no choices,
  so none of this feedback could be seen in dev. Behaviour is unchanged.
- **`.claude/rules/kiosk.md`** said every dot is red; it now holds the new menu, item and basket rules.

