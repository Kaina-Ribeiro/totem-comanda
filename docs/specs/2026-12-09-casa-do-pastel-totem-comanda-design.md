# Totem: take-out orders and menu changes for A Casa do Pastel

Date: 2026-12-09. Status: approved for build on 9 Dec 2026 (Bruno wrote it; Kai asked to build it).
Plan: `docs/plans/casa-do-pastel-take-out-and-menu.md`. Repository: `totem-comanda` (`apps/web`), and
the shared contract `contract/openapi.yaml`.

Companion design: `2026-12-09-casa-do-pastel-api-design.md` (the Core API side of take-out). Both
share the contract section below word for word.

## 1. Intent

A Casa do Pastel's menu is being reorganised on itodev by configuration only (subcategories,
descriptions, drink options, extras, removable ingredients). The owner asked for five things that
configuration cannot do:

1. **Take-out orders.** The shop also sells to take away, and the kiosk shows a fixed "Para comer
   aqui" and always sends `DINEIN`. The guest must choose between eating in and taking away, and
   the kitchen must see a take-out order clearly so it gets packed. This one also needs the contract
   and the Core API (companion design).
2. **A visible scrollbar on the category rail.** Guests do not notice that the rail scrolls; today
   the only hint is a fade at its bottom.
3. **One colour for the category dots.** The dots and the background of products without a photo
   rotate through four tints by position. That came from the bakery prototype and means nothing, so
   a guest may read meaning into it.
4. **Larger item descriptions.** Guests read standing, about half a metre from the screen.
5. **Subcategory navigation.** A category with subcategories shows everything in one long scroll
   (`SectionGrid` in `menu-screen.tsx`). On itodev that happens in "Pastéis Salgados" (9
   subcategories) and "Bebidas" (5).

## 2. Goals, non-goals, anti-goals

Goals:

- At the start of the order the guest picks "Comer aqui" or "Para levar"; the choice shows during
  the whole order and can be switched.
- The kiosk shows the take-out prices the Core API sends for a take-out order.
- The kitchen board shows "PARA LEVAR" on take-out orders.
- The back office edits the take-out price, and the report shows take-out orders and revenue.
- The category rail visibly scrolls; dots and photo-less backgrounds have no meaningful colour; the
  item description reads comfortably; subcategories open as a grid of tiles.

Non-goals:

- Order types other than `DINEIN` and `TAKE_OUT` (pickup, delivery and the rest of the enum).
- Take-out for table orders. Waiter app orders stay `DINEIN`.
- A take-out price field for options in the back office (only items, combos and sizes get it).
- Packaging charges added automatically.
- A scrollbar on the products area: the last card cut at the bottom already shows it goes on.

Anti-goals:

- The dine-in flow changes in any way the guest, the kitchen or the owner would notice, other than
  the new choice screen, the switchable pill and the visual changes of sections 5.3 to 5.6.
- The kiosk computes a price. The Core API keeps deciding every price, total and display price.

## 3. Constraints

- The contract is the source of truth. `contract/openapi.yaml` is owned by this repository and a
  change needs both partners (Kai and Bruno) to approve. This change is **2.3.0**, on top of 2.2.0.
- `CLAUDE.md`, `contract/README.md` and the pilot SPEC (D-7) say the kiosk is dine-in only. This
  design is the request that lifts it; those lines change with it.
- Kiosk rules (`.claude/rules/kiosk.md`): the menu is loaded once per journey and kept in memory;
  the ARM board is slow, so no new dependency and no heavy effects; yellow is a fill, never text.
- The totem can ship before the Core API serves take-out: the new controls hide behind a
  `CORE_UNSERVED` name (`.claude/rules/core-unserved.md`).
- KISS throughout.

## 4. Approaches

### 4.1 How the take-out price reaches the kiosk (chosen: 1)

1. **The menu is loaded for the chosen order type.** `getActiveMenu` takes `orderType`; the Core API
   resolves the display prices ("A partir de R$ X") for that type; the kiosk shows the type's price;
   totals and orders accept `TAKE_OUT`. Switching the type reloads the menu and re-prices the
   basket. Cost: one more query parameter, one cached menu per type.
2. **One menu, the kiosk picks the price.** No menu change, but the display price stays dine-in only,
   and fixing it needs a second display-price field per item; it also moves price logic to the kiosk.
3. **"Para levar" as a note on the order.** No contract change, but no take-out price, and the paper
   and the report cannot tell the type. Dropped.

Chosen 1: the Core API stays the only place that computes prices, and switching reuses the reload
the kiosk already does when the guest changes language.

### 4.2 Sugarcane juice packaging (chosen: C)

The sugarcane juice has a paid "Embalagem viagem" extra (R$ 1,00).

- A. Keep it as the guest's choice. Guests forget it and the shop packs without charging.
- B. The API adds it to take-out orders. A special rule for one item.
- C. Remove the extra and give the juice sizes a take-out price R$ 1,00 higher. Configuration only,
  using the take-out price this design adds.

Chosen C. It is configuration (section 6), not code.

### 4.3 Switching the type during the order (chosen: B)

- A. No switch; to change, the guest cancels and starts again, losing the basket.
- B. The pill on the menu and basket screens switches the type; the menu reloads and the basket is
  re-priced.

Chosen B.

### 4.4 Category dots (chosen: B, from the mockups)

- A. No dot.
- B. One red dot (`detail`, `#d52b1e`) on every category.

Chosen B.

## 5. Design

### 5.1 Contract 2.3.0 (both partners approve)

- `GET /v2/menus/active` gains an optional query parameter `orderType` (`OrderType`, default
  `DINEIN`). `DINEIN` and `TAKE_OUT` are accepted; any other value is `422 ORDER_TYPE_UNAVAILABLE`.
  The answer's `displayPrice` values and its `ETag` are for that type.
- `OrderType`: the description says the kiosk accepts `DINEIN` and `TAKE_OUT`. The enum does not
  change.
- `POST /v2/totals`, `POST /v2/discounts/apply`, `POST /v2/discounts/cancel` and `POST /v2/orders` accept `DINEIN`
  and `TAKE_OUT`; anything else stays `422 ORDER_TYPE_UNAVAILABLE`. Every place that says
  "must be `DINEIN`" is updated.
- `POST /v2/orders`: the order takes its type from the stored basket. When the request's `orderType`
  differs from the basket's, the answer is `409 BASKET_CHANGED` (the kiosk already re-prices and
  asks the guest to confirm on that code).
- `takeOutPriceOverride`: "Price for take-out orders; `price` when absent." The same rule as
  `dineInPriceOverride`, for products, sizes, options and combos.
- Order responses (`submitOrder`, `GET /v2/orders/{number}`, the kitchen list and status changes) return the stored `orderType`. Table
  orders are always `DINEIN`.
- `DailyReport` gains two required fields: `takeOutCount` (integer) and `takeOutRevenue` (`Money`),
  counted with the same rules as `ordersCount` and `revenue` (cancelled orders excluded).
- The contract `README.md` and the pilot wording ("Dine-in only") are updated.

### 5.2 Take-out on the totem

- **Gate.** A new `CORE_UNSERVED` name, `take-out`. While listed: no choice screen (every order is
  `DINEIN`), the pill is not tappable, the back office hides the take-out price fields and the report
  hides the take-out line. The kitchen card shows the label whenever an order says `TAKE_OUT`, with
  no gate.
- **Journey state (`journey-state.ts`).**
  - `Journey` gains `orderType: "DINEIN" | "TAKE_OUT"` (initial `"DINEIN"`) and a phase `"orderType"`
    between `"attract"` and `"starting"`.
  - The attract tap moves to `"orderType"` (or straight to `"starting"` when `take-out` is unserved).
  - A new action `pickOrderType` sets the type and moves to `"starting"`, which loads the menu for
    that type, as `start` does today.
  - A new action `switchOrderType` flips the type during the order. It reloads the menu for the new
    type, like the language change does (`relocalized`). The basket, the coupon and the section trail
    (5.6) are kept.
  - `totalsKey` includes `orderType`, so totals of the old type are never shown as current.
  - The type is fixed once the guest opens checkout: the pill shows only on the menu and basket
    screens, and the reducer ignores `switchOrderType` in any other phase. So a payment session is
    never created for one type and the order submitted for another.
  - `"orderType"` joins `IDLE_PHASES`. The idle reset and `reset` go back to `initialJourney`, which
    is dine-in.
- **Choice screen (new `order-type-screen.tsx`).** Title "Onde você vai comer?" ("Where will you
  eat?"), two large buttons, "Comer aqui" ("Eat in") and "Para levar" ("Take away"), and the
  cancel button back to the attract screen. Its layout follows the kiosk look; there is no mockup.
- **Pill (`menu-screen.tsx`, `basket-screen.tsx`).** It shows "Para comer aqui" or "Para levar" plus
  a red "⇄ trocar" ("⇄ change"). One tap switches to the other type, with no confirmation step. The
  loading overlay shows while the menu reloads, and the total updates when the basket is re-priced.
- **BFF calls.**
  - `loadActiveMenu(language, orderType)` in `lib/kiosk/core.ts` sends `orderType`. The ETag cache
    key becomes `${deviceId}:${language}:${orderType}`.
  - `app/kiosk/actions.ts` sends the journey's type everywhere it sends `"DINEIN"` today: totals,
    apply and remove discount, and submit order.
- **Menu reading (`menu-graph.ts`).** `readMenu` takes the order type. `Product.price` and each
  option and size price become the type's override when set, else `price`. This is the same display
  rule as today's `dineInPriceOverride ?? price`, one per type.
- **Strings (`strings.ts`, pt-BR and en).** `menu.takeOut`, `menu.switchType`, `orderType.title`,
  `orderType.dineIn` and `orderType.takeOut`. `menu.dineIn` stays.
- **Kitchen.**
  - `lib/kitchen/order.ts` gains `takeOutLabel(order)`, which returns "PARA LEVAR" for `TAKE_OUT` and
    null otherwise.
  - `order-card.tsx` shows a full-width "PARA LEVAR" strip under the band, like the "Mesa 7" strip,
    in the kitchen's strongest contrast. The order drawer shows it in its header.
  - Dine-in cards do not change.
- **Back office.** The item form gets "Preço para levar (R$)" next to "Preço para comer aqui", for
  `ITEM` and `COMBO_MEAL` (`catalogue-form.ts` reads `takeOutPriceOverride`; empty means no
  override). Size rows (`OptionRows` with `mode="sizes"`) get a take-out price column, because sized
  items carry their prices on the sizes. The report page gets a "Para levar: N pedidos, R$ X" line.
- **Mock (`mock/v2`).**
  - Accepts `orderType` on the menu, totals, discounts and orders, with the same `422` and `409`
    rules as the Core API, stores the type, splits the report, and has `npm run mock:orders` accept
    `--take-out`.
  - The A Casa do Pastel seed gets the juice's take-out size prices and loses the packaging extra.
  - Prism validates everything against 2.3.0.
- **Docs.** The "Dine-in only" bullets in `CLAUDE.md` and `contract/README.md`, and
  `core-unserved.md` (the new name).
- **Tests (vitest, the project's style).**
  - Journey reducer: tap leads to `orderType`, then `starting`; a switch keeps the basket, coupon and
    trail and changes `totalsKey`; reset goes back to dine-in; with `take-out` unserved the choice is
    skipped.
  - `readMenu`: take-out prices with and without an override.
  - Actions: the type is sent on every call that sends the basket.
  - Choice screen and pill rendering.
  - Kitchen card with and without the strip.
  - Item form reading of the take-out price, for items and sizes.
  - Report line.

### 5.3 Visible scrollbar on the category rail

- The rail (`nav` in `menu-screen.tsx`) drops `[scrollbar-width:none]` and the hidden webkit
  scrollbar and shows a bar that is always visible: 14 px wide, rounded, track `line` (`#e2e2e2`),
  thumb `muted` (`#5c5c5c`). It uses `::-webkit-scrollbar*` rules for the kiosk's Chromium, with
  `scrollbar-color` as the fallback. The rail's right padding goes from 18 px to about 10 px, so the
  names lose almost no width.
- The bottom fade stays, clear of the bar.
- The products area does not change.
- To check on the board (phase 4): Chromium on Linux does not hide the bar as an overlay.

### 5.4 Category dots and photo-less backgrounds

- `TINTS` goes. Every dot is `bg-detail` (`#d52b1e`), for selected and unselected categories alike.
- A product without a photo always has the `image-bg` background (`#ececec`), with its initial as
  today. A sold-out product keeps `bg-ground`.
- Tests: no class from the old rotation is left on the rail or the grid.

### 5.5 Item descriptions

- **Item screen (`item-screen.tsx`):** the description goes from 34.5 px `text-muted` to 42 px
  `text-ink`, with line-height 1.4. It stays under the 72 px name.
- **Menu card (`ProductCell`):** one line of the description under the name, 27 px, a dark grey with
  at least 7:1 contrast on white (the mockup used `#4a4a4a`), cut with an ellipsis. Nothing shows when
  there is no description. The card's height grows by that one line.
- Tests: the card shows the line when there is a description and nothing when there is none.

### 5.6 Subcategory navigation

No change to the contract, the Core API or the menu shape: `Section` in `menu-graph.ts` already has
`sections` and `picture`.

**Behaviour:**

1. Tapping a category that has subcategories shows its name and description, then its own products
   (if any), then a grid of tiles, one per subcategory. No subcategory's products show yet.
2. Tapping a tile shows only that subcategory: its name as the title, its products, and a "Voltar"
   ("Back") button that goes up one level.
3. It works at any depth: a subcategory with subcategories shows its own tiles. "Voltar" goes up one
   level at a time.
4. The rail keeps the top category marked while the guest is inside one of its subcategories.
5. The trail goes back to the top category when the guest picks another category on the rail, and it
   clears when the journey ends and on the idle reset.
6. A category without subcategories looks as it does today.
7. Opening an item and closing it returns to the same subcategory.
8. A language or order-type switch keeps the trail, because the reloaded menu has the same ids. If
   part of the trail no longer exists, it is cut back to the deepest level that still exists.

**Look (mockup approved):**

- The tiles use the product grid: 2 columns, 240 px tall, 30 px radius.
- Without a photo, a tile has the `image-bg` background with the subcategory name centred inside
  (display font, about 48 px) and "N opções" under the tile.
- With a photo (`Photo`, `thumb` variant), the photo fills the tile and the name and "N opções" go
  under it.
- Each tile has a round yellow chevron in its corner.
- The whole tile is one button, with an accessible name of the subcategory name plus the count.
- "Voltar" sits above the title, in the shape of the item screen's back button (84 px tall, rounded,
  chevron and label), on the `ground` fill.
- The title's count keeps counting every product below the current level (`countProducts`), as
  today.

**State and components:**

- `Journey.sectionId: string | null` becomes `sectionPath: string[]`, the ids from the top category
  down. An empty path means the first category.
- Actions:
  - `pickSection` (rail) sets the path to `[id]`.
  - New `openSubsection` adds an id at the end of the path.
  - New `sectionBack` removes the last id, and does nothing at the top level.
  - `reset` clears the path.
- A pure helper `resolveTrail(menu, path)` returns the sections along the path, cut at the first id
  that does not resolve. The screen reads the current section from it, and the rail marks
  `trail[0]`.
- `menu-screen.tsx` replaces the recursive `SectionGrid` with:
  - the current section's products (today's grid);
  - a new `SubsectionTiles` grid with one `SubsectionTile` per subcategory;
  - the "Voltar" button when the path has more than one id.
- The rail's scroll-into-view effect follows `trail[0]`.
- New strings in pt-BR and en: `menu.back` ("Voltar" / "Back") and the tile's accessible label.

**Tests (vitest):**

- Reducer and `resolveTrail`: enter, enter deeper, back, back at the top, picking another top
  category, reset, the trail kept across `relocalized` and `switchOrderType`, and the trail cut when
  an id disappears.
- Rendering: the tile grid with and without a photo; products before tiles when a category has both;
  only the subcategory's products inside it, with "Voltar"; the rail keeps the top category pressed;
  a category with no subcategories renders as today.

## 6. Configuration after the release (itodev, not code)

Once the Core API serves take-out and `take-out` is off the itodev `CORE_UNSERVED` list:

- Remove "Embalagem viagem" from the sugarcane juice group.
- Set the take-out price of the 300 ml size to R$ 7,00 and of the 500 ml size to R$ 11,00.

These prices come from the menu document (R$ 6,00 and R$ 10,00, plus R$ 1,00).

## 7. Order of work

1. Both partners approve contract 2.3.0.
2. Sections 5.3 to 5.6 do not depend on the contract and can ship first.
3. Take-out (5.2) is built against the mock behind `take-out`, in parallel with the Core API.
4. On itodev, take `take-out` off `CORE_UNSERVED` once the Core API with 2.3.0 is deployed, then do
   section 6.

## 8. Left to the builder

- The exact look of the choice screen within the kiosk's look (`docs/pastelaria/SPEC.md`), and the
  icons.
- The exact kitchen colour of the "PARA LEVAR" strip, within the kitchen's palette.
- The names of the new files, helpers and strings keys, following the repository's conventions.
- How the report page lays out its new line.
