---
paths:
  - 'apps/web/src/app/kiosk/**'
  - 'apps/web/src/components/kiosk/**'
  - 'apps/web/src/lib/kiosk/**'
  - 'apps/web/src/app/sw.ts'
  - 'apps/web/src/app/globals.css'
  - 'apps/web/next.config.ts'
  - 'apps/web/public/kiosk/**'
  - 'docs/prototype/**'
  - 'docs/pastelaria/**'
---

# Kiosk: performance, photos and look

The prototype (12 screens) is the visual reference: `docs/prototype/README.md` has the colour
tokens, type scale and per-screen notes. It is drawn at 720x1280; the real screen is 1080x1920,
so multiply prototype sizes by 1.5. Kiosk UI copy is pt-BR first, with English as the second
language.

The prototype rules the kiosk's **layout** only. Its colours, fonts and text sizes come from
`docs/pastelaria/SPEC.md` (COM-176, Kai and Bruno, 28 Nov 2026): white and light grey, yellow
buttons with dark text, red details, text about 15% larger than the prototype's. The tokens are
overridden on `.kiosk-theme` in `src/app/globals.css` (the kiosk stage and Loja's preview), so the
rest of the back office keeps the tokens of `@theme`. `.kiosk-stage` only scales the stage to the
window. In kiosk code: yellow (`accent`) is a fill, never a text colour; text on
it is `on-accent` (dark); text over a photo or a dark area (`night`, `ink`, `danger`) is `on-dark`;
no italics (Baloo 2 has none). The opening screen (COM-198, contract 2.2.0) shows the store's
`attract` when the owner set it in Loja → "Tela de abertura" (cover photo, subtítulo, título, frase,
PT and EN); `attractContent()` (`src/lib/kiosk/attract.ts`) falls back field by field to the
kiosk's own: `public/kiosk/hero.jpg` (still the bakery's) and `attract.*` in `strings.ts`. The
cover and the logo are stored as their `MediaAsset.url` (`uploadImageUrl`), so a new photo has a new
address and no cache keeps the old one. Loja previews that screen (COM-214): the same
`AttractScreen` and language pill, scaled, drawn from the unsaved form (`openingAsTyped`).

## Menu screen (COM-202, design `docs/specs/2026-12-09-casa-do-pastel-totem-comanda-design.md` 5.3–5.6)

- The category rail shows its scrollbar, always (`.kiosk-rail` in `globals.css`: 14 px, track
  `line`, thumb `muted`; `scrollbar-color` only as the fallback). Never hide it again.
- Every category dot is yellow (`bg-accent`), dark (`bg-on-accent`) on the picked category, whose
  button is already yellow (the shop's feedback, COM-205). A product without a photo sits on
  `image-bg`: colour carries no meaning on the menu. Sold out stays `bg-ground`.
- The menu card shows name, price and +, no description (the item screen has it). "A partir de"
  only when a required choice changes the price (`productPrice`, `priceIsFixed`).
- Back from an item or the basket, the menu lands where the guest was: `KioskJourney` keeps
  `menuScrollRef` (a ref, no re-render), `MenuScreen` writes it on scroll and restores it on mount
  for the same `sectionPath`; it clears when the journey ends.
- Subcategories open as tiles (`SubsectionTiles`), never as one long scroll. The journey holds
  `sectionPath` (ids from the top category down); `resolveTrail()` (`section-trail.ts`) reads it
  and cuts it where a section left the menu. The rail marks `trail[0]`; "Voltar" goes up one level.

## Item screen and "Seu pedido" (COM-205, design `docs/specs/2026-12-09-kiosk-guest-feedback-design.md`)

- Squares only for a required single choice (`min 1, max 1`, not INGR); every other group is a list.
- The add button's second line is `draftPrice` (`src/lib/kiosk/display-price.ts`, display only,
  SPEC 4.2): "A partir de" until the required choices are made, then the price times the quantity.
  Disabled, it is `wheat`, not half opacity, so the price stays readable.
- "Seu pedido": one round of cross-sell (COM-214): an item picked on the cross-sell sheet
  (`Journey.item.fromOffer`) offers nothing when saved. No coupon row (`COUPON_ON_BASKET` in `kiosk-journey.tsx` brings it back; sheet and
  state stay), "Selecionar mais itens" next to paying. The cross-sell sheet takes any quantity of a
  product with no choice.
- Under each line (COM-214, design `docs/specs/2026-12-11-kiosk-adjustments-totem-design.md` 5.4):
  the free choices on one line, "Sem:" on one line, and the line's bill: a non-sized dish puts its
  own base price beside its name on the header row (without repeating its name), a sized item keeps
  its size as the base row under the name, followed by one "+" row per priced choice and, under
  "Com:", per extra (`INGM`), then "Total do item" ("Total de cada" and "n × price" from 2 up). A
  line with nothing besides the dish has one price at the top right. Kept ingredients never show.
  `lineSummary` reads the menu and the picks; every amount is the priced unit's, never computed, and
  hidden until the line is first priced: the base is the product line's `price`, each row an option
  line's `total`. On a sized item the base is the size line's `price` and the option lines under the
  size count as the product's (itodev hangs the extras from each size).

## The menu changes mid-order (COM-209, design `docs/specs/2026-12-10-kiosk-menu-change-mid-order-design.md`)

- The journey keeps the Core's ETag of its menu (`menuEtag`, from `beginJourney` and
  `switchLanguage`). Every opening of "Seu pedido" (from the menu, an item or checkout) asks
  `refreshMenu({ language, orderType, etag })`; so does a basket the Core refuses there with
  `VALIDATION_FAILED`, once per basket (`recheckedKey`: no loop). Never on the menu or item
  screen. The reducer starts and drops the check (`menuCheck`); an answer for a screen the guest
  left, a failure or one later than 3 s (`MENU_CHECK_TIMEOUT_MS`) changes nothing. A tap on pay
  during the check waits for it (spinner on the button); a changed menu drops that tap.
- A new menu fits every line (`fitLine` / `fitBasket`, `src/lib/kiosk/menu-change.ts`): only the
  same option id is the same option; ingredients taken out stay out; a pick whose group left goes
  to the one group of its level that offers it; a price that moved is a change (compared, never
  added). The same fitting runs on a language switch and on the order-type pill (there without
  prices). Identical lines after fitting are not merged.
- "Seu pedido" shows "Um de seus itens mudou, confira a descrição!" (`bg-butter`), "Mudou" on a
  changed line until it is saved or removed (`altered`), and "Escolha: {grupo}" on a line short of
  a required choice (`lineMissingChoice`, from the menu): then the basket is not priced, the total
  is "—" and paying is off. `totalsKey` holds `menuEtag`, so a price-only change is priced again.

## Take-out on the journey (COM-204, same design, 5.2)

- `Journey.orderType` (`DINEIN` by default and after every reset). With `take-out` served (the gate
  reads `isServed("take-out")` and passes `takeOut` to `KioskJourney`), the tap opens
  `OrderTypeScreen` ("Como você quer seu pedido hoje?", phase `orderType`; COM-214: the store's logo
  or name and subtítulo on top, two cards side by side, no button back: the idle guard ends an
  abandoned choice, after `ORDER_TYPE_IDLE_MS` when the store has the idle warning off); unserved, the tap starts dine-in as before. Every call that loads the menu or sends the basket
  carries the journey's type, and `totalsKey` includes it. The cards sit where the guest may have just tapped,
  so the choice ignores taps for its first 400 ms (`ORDER_TYPE_TAP_GUARD_MS`): a double tap on the
  attract screen does not pick a type.
- The pill (`OrderTypeSwitch`) on the menu and basket screens switches the type in one tap: the menu
  reloads (`switchLanguage(language, type)`, loading overlay), basket, coupon and trail stay, and the
  basket is re-priced. The reducer ignores `switchOrderType` outside menu and basket: the type is
  fixed once checkout opens. A switch that cannot load keeps type and menu and shows a retry notice
  (`RetryNotice`, like a failed language change). Unserved, the pill is plain text, as before.

## Kiosk performance rules (the ARM board is the weakest part)

- Load the menu once at journey start and keep it in memory (spec OP-START-04). Menu, item and
  cart are one client-side flow with two server calls, and neither blocks a tap: the Core API
  pricing the basket (`POST /v2/totals`, debounced 400 ms after a change), and the menu check each
  time "Seu pedido" opens (`refreshMenu`, normally a `304`; below). Nothing else calls the server
  mid-journey.
- The attract, closed and unavailable screens are Server Components. Client code only for the
  journey (menu, item builder, basket, checkout and the success screen with its countdown), the
  paused screen and the idle timer.
- Menu photos (COM-173) go through `<Photo>` (`components/kiosk/journey/photo.tsx`), in two variants
  only (`PHOTO_PROPS`, `src/lib/kiosk/photos.ts`): `thumb` (one fixed 384 px width, used by the grid,
  the basket and the swap and cross-sell sheets) and `hero` (the item screen, over the thumbnail).
  Never give the thumbnail `fill sizes`: Chromium then draws the 1080 px variant it already holds
  and decodes it for every cell. Right after the menu loads, the journey preloads every photo in
  the background (`photo-preload.ts`), so a category or an item opens with no image request.
- The service worker keeps photos for 30 days (`photos` cache in `src/app/sw.ts`, up to 600) and
  the optimizer for a day (`images.minimumCacheTTL`; not longer while COM-45 is open). On the first
  kiosk render after a start, then every 10 minutes, the server resizes the active menu's photos
  in the background (`warmMenuPhotos`, production only), in the widths of `KIOSK_PHOTO_WIDTHS`.
- The service worker never caches the BFF's `/api/*` routes (`NetworkOnly` in `sw.ts`: a cached
  kitchen order list was served as current when the server dropped), nor pages and their RSC
  payloads (`isLiveRequest`, COM-10: defaultCache's `others` served yesterday's kiosk or kitchen
  page instead of the offline screen). A page load the server cannot answer gets the precached
  `/~offline`, which reloads by itself once the server answers (≤ 5 s). To check: production build,
  open `/kiosk`, stop the server, reload → "Temporariamente offline"; start it → back by itself. `SerwistProvider` in
  `src/app/layout.tsx` runs with `reloadOnOnline={false}` (a reload on reconnect lost the basket
  and a Pix just paid) and `cacheOnNavigation={false}` (it rendered every navigation twice on the
  server); `useOffline` and the offline overlay handle reconnecting (COM-201).
- No kiosk screen may wait forever: every screen ends in the success countdown, the idle guard or
  its own countdown. "Procure o caixa" (paid, order refused) goes back to the start after 90 s or
  on "Concluir", and the idle guard stays on under "Cancelar o pedido?" (COM-201).
- CSS transitions only. No blur or heavy shadows in animation.
- Keep the bundle in check with `npm run analyze` (baseline: ~181 KB gzip of JS on `/kiosk`); the
  real board is tested in phase 4, so do not let client code grow without a reason.
