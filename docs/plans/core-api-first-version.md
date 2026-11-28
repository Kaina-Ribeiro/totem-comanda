# Core API: what is left for the first version

Date: 2026-11-28. For Bruno. Written from the totem side (Kai), after reading the Core API at
commit `48a0dc8`, the contract `2.0.0` and the totem mock. Nothing here changes the contract.

Status: **not started**. One status line per task below; update it as the work moves.

## 1. Where we are

- The Core API serves 45 of the 64 contract operations: 36 implemented, 9 with a fixed answer.
- The other 19 answer `501`. The totem calls 18 of them from screens that exist today.
- The API runs only on Bruno's machine. On Cubeship the `comanda` project has only `mock` and `web`.
- The seed is still the bakery's. The first client is now A Casa do Pastel (Kai and Bruno,
  28 Nov 2026).

## 2. Decided (Kai and Bruno, 28 Nov 2026)

In the first version, to build in the Core API:

1. Coupons.
2. Badges ("Selos").
3. Device management ("Aparelhos").

Left out of the first version. The totem hides their buttons, nothing is deleted:

- Store pace (normal, busy, paused): `setKitchenPace`, `setStorePace`, `setPaceWaitMinutes`.
  `getKitchenPace` and `getStorePace` keep their fixed `NORMAL` answer.
- Forcing a menu: `forceMenu`, `clearForcedMenu`.
- Closing the day: `closeKitchenDay`.
- Owner cancel: `cancelOrder`.

Also not in this plan: `streamKitchenEvents` (the kitchen polls every 2 s without it), `getOrder`
(the app does not call it), and the real payment provider (needed only for production).

## 3. Tasks

Suggested order: T1 and T2 first, so everything after is tested on `itodev` with the real totem.
Then the smallest feature first.

| Task | What | Size | Status |
|:--|:--|:--|:--|
| T1 | Run on Cubeship `itodev` | small | done 28 Nov 2026 (Bruno) |
| T2 | Pastelaria seed | small | done on `itodev` 28 Nov 2026 (Bruno); 9 items still without a photo |
| T3 | Badges | small | not started |
| T4 | Device management | medium | not started |
| T5 | Coupons | large | not started |

### T1. Run on Cubeship `itodev`

**Done on 28 Nov 2026.** Checked through Cubeship the same day: app `comanda/itodev/core-api`
is running (profile `itodev`, PostgreSQL 17, MongoDB 8, a volume at `/data/media`), internal host
`cubeship-comanda-itodev-core-api`, port `8080`. The `itodev` `web` app already reaches it: a
`GET /media/<file>` through the totem's address arrived at the API. Not checked yet: a full
order with one login per role. The list below is kept as the record of what the task asked for.

What was missing: the repository had no Dockerfile, and there was no app for the API on Cubeship.

- Dockerfile for the Spring Boot app (JDK 27), listening on `8080`.
- Cubeship project `comanda`, environment `itodev`: one app for the API, PostgreSQL 17, MongoDB 8.
- A volume on the media directory (`kiosk.media.directory`, today `./data/media`), so pictures
  survive a deploy.
- Configuration through environment variables, no code change. Spring reads them from the property
  names already in `application.yml`:

  | Variable | Value |
  |:--|:--|
  | `SPRING_PROFILES_ACTIVE` | `itodev` (loads the seed: store, owner, devices) |
  | `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | the Cubeship PostgreSQL |
  | `SPRING_MONGODB_URI` | the Cubeship MongoDB |
  | `KIOSK_MEDIA_DIRECTORY` | the volume's path |

- Not for production: the simulated gateway approves every payment.

Done when: from another app in the same Cubeship environment,
`POST http://<api internal host>:8080/v2/devices/auth` with the seeded kiosk answers `200`.
Tell Kai the internal host; he points the `web` app's `CORE_API_URL` at it.

### T2. Pastelaria seed

**Done on `itodev` on 28 Nov 2026.** Seen on the totem the same day: store "Pastelaria do
Brunera", one menu ("Cardápio da Pastelaria") with 4 categories and 16 items. Kai's side then
added, through the back office, the 7 photos that match an item (carne, queijo, frango, pizza,
palmito, caldo de cana, the pastel + caldo combo), from `apps/web/mock/media/casa-do-pastel/`.
Still without a photo, because none exists yet: Pastel de Camarão, Pastel de Carne Seca, Pastel de
Banana com Canela, Pastel de Chocolate, Pastel de Doce de Leite, Pastel Romeu e Julieta, Água
Mineral, Refrigerante Lata, Suco de Laranja Natural. Not checked: whether the repository's seed
files carry this data, or only the `itodev` database.

Checked end to end on `itodev` the same day, one login per role: the kiosk priced a Pastel de
Queijo with Bacon at R$ 15,00, the simulated Pix was approved, the order got number 2, the kitchen
screen showed it and moved it to "Preparando", and the daily report counted it.

What was missing: the store was named "Padaria do Pai do Brunera" (`db/seed/V3_1__seed.sql`) and
`seed-bakery.mjs` loads Abigail Coffee's menu.

- Store name: A Casa do Pastel.
- Menu: the 16 items the totem mock uses, in `apps/web/mock/v2/seed-casa-do-pastel.ts` (branch
  `release/v0.8` of the totem repository), with the photos in
  `apps/web/mock/media/casa-do-pastel/` (JPEG).
- Prices and some flavours there are invented. They are replaced when the printed menu arrives.
- Changing `V3_1__seed.sql` changes its Flyway checksum: a database that already ran it needs a
  clean start (as the `local-stack` skill says).

Done when: the kiosk on `itodev` opens with the pastelaria's menu and photos.

### T3. Badges

Operations: `listBadges` (today always `[]`), `putBadge`, `deleteBadge`.
Schema: `Badge` (`id`, `name`, `textColour`, `backgroundColour`, `translations`).
Mock reference: `routes-admin.ts` (badges block), `menu.ts` (`badges` in the guest menu and the
`badgeIds` rule).

Rules:

- `putBadge` creates or replaces; the path id is the badge's id. A colour outside
  `^#[0-9A-Fa-f]{6}$` is `422 VALIDATION_FAILED`.
- `deleteBadge` is refused with `422 MENU_INVALID` while an item lists the badge in `badgeIds`.
  An unknown id is `404`.
- An item's `badgeIds` may name only badges that exist (`MISSING_LINK` otherwise).
- `GET /v2/menus/active` returns the badges in `badges`, with `name` resolved to `language` and
  without `translations`.

What changes in the current code:

- `CatalogValidator` (line 192) refuses every `badgeIds` value today. It must check against the
  stored badges.
- `GuestMenuBuilder` (line 58) sends an empty `badges` list today.
- `AdminController.listBadges` returns an empty list.
- Storage: the badges are validated together with the catalogue, so the simplest place is the
  catalogue document (a `badges` array next to `entities`), written with the same version check.

Done when: on the totem back office, "Selos e sugestões" creates a badge, the item editor ticks
it on an item, and the kiosk shows it on that item's card.

### T4. Device management

Operations: `listDevices` (today always `[]`), `createDevice`, `replaceDevice`,
`rotateDeviceSecret`, and `sendHeartbeat` (today `204` without storing).
Schemas: `DeviceInput`, `AdminDevice`, `DeviceCredentials`, `Heartbeat`.
Mock reference: `routes-devices.ts`.

Rules:

- `createDevice`: the server makes the id (the body has none) and a random secret. The secret is
  answered once, in `DeviceCredentials.deviceSecret`, and only its hash is stored. `201`.
  The mock's ids are `KIOSK-TBT-00N` and `KITCHEN-TBT-00N`; any format works if it does not
  collide with the seeded ids.
- `replaceDevice`: saves every `DeviceInput` field. `status: DISABLED` stops the device at once:
  its tokens are dropped, and sign-in answers `403 DEVICE_DISABLED` (already so today).
- `rotateDeviceSecret`: new secret, answered once; the old secret and the device's tokens stop
  working.
- `sendHeartbeat`: stores `appVersion`, `screenResolution`, `ip` (the body's, else the request's
  source address) and the time as `lastSeenAt`.
- `AdminDevice.online` is true when a heartbeat arrived in the last 3 minutes.
- `reportDeviceStatus` can keep answering `204` without storing: no screen reads it.

What changes in the current code:

- Table `device` (migration `V3`) has no column for `printerEnabled`, `atCapacityMode`,
  `appVersion`, `lastSeenAt`, `ip` and `screenResolution`. `status` maps to `enabled`.
- `DeviceConfigService` (lines 50 and 52) sends `printerEnabled: false` and
  `atCapacityMode: false` fixed. They now come from the device row.
- `TokenRepository` only deletes expired tokens. It needs a delete by device.
- `AdminController.listDevices` returns an empty list; `DevicesController.sendHeartbeat` stores
  nothing.

Done when: on the back office, "Aparelhos" lists the two seeded devices with online or offline,
creates a third one and shows its secret once; that device pairs at `/setup`; disabling it makes
its browser show the "device disabled" screen.

### T5. Coupons

Operations: `applyDiscount`, `cancelDiscount`, `listDiscountRules`, `putDiscountRule`,
`deleteDiscountRule`.
Schemas: `DiscountRule`, `DiscountRequest`, `DiscountResponse`, `Award`, `ResponseDiscount`.
Mock reference: `pricing.ts` (`couponCents`, `checkCoupon`, `priceBasket`), `orders.ts`
(`applyDiscount`, `cancelDiscount`, `usesCount` on order), `routes-admin.ts` (the rules).

Back office rules:

- `putDiscountRule` creates or replaces. A code another coupon uses is `409 DISCOUNT_CODE_TAKEN`.
  `usesCount` in the body is ignored: the API keeps it. `code` matches `^[A-Z0-9]{3,20}$`.
- `deleteDiscountRule`: `204`, or `404` for an unknown id.

Kiosk rules:

- One coupon per basket. `applyDiscount` takes the code from the `Award` of type `CODE`
  (`id` = the code, compared in upper case) and attaches it to `basketId`.
  - The same code again: `409 COUPON_ALREADY_APPLIED`.
  - A different code replaces the current one.
  - Unknown, inactive, outside `validFrom`/`validTo`, or subtotal under `minOrderTotal`:
    `422 DISCOUNT_INVALID`, with the reason in `detail` in pt-BR (the kiosk shows it; the mock's
    texts are "Cupom não encontrado", "Cupom fora da validade", "Pedido mínimo de R$ 20,00").
  - `usesCount` reached `maxUses`: `422 DISCOUNT_LIMIT_REACHED`.
  - The answer is the award with `description` (the rule's name, in `language`), `type: CODE`,
    `source: COMANDA`, `isExternal: false` and `discountAmount`.
- `cancelDiscount` takes the codes in `codesToRemove` off the basket. Unknown codes are ignored.
  `204`.
- The discount amount:
  - `PERCENT`: `value` percent of each product line, each rounded half up to the cent, then
    summed.
  - `FIXED`: `value` in BRL, never more than the subtotal, shared across the lines.
  - `maxDiscount` caps both.
- `createTotals` on a basket with a coupon returns `discount`, `total = subTotal - discount`, and
  one entry in `discounts` (`id` = the code, `name`, `rate` for a percent coupon, `value`,
  `locked: false`). A coupon that is no longer valid for the basket is left out without an error,
  as the mock does.

What changes in the current code:

- `BasketPricer` (lines 83 and 87) sends `discount: 0` and `discounts: []` fixed.
- Table `basket` (migration `V4`) has no column for the coupon code.
- `createPayment` already prices the basket again and compares totals. With the coupon in that
  pricing, a coupon that stopped being valid gives `409 BASKET_CHANGED` with no extra code.
- The order takes its totals from the payment session's copy, so the discount reaches the order
  without a change there. `submitOrder` adds 1 to the rule's `usesCount`, in the same
  transaction.
- `DailyReports` (line 52) sends `discountTotal` as zero fixed. It becomes the sum of the sold
  orders' `discount`.
- New storage for the rules (PostgreSQL), and a new entry in the dependency table of
  `AGENTS.md` (who calls the coupon rules: `basket` to price, `order` to count a use).

Done when: on the back office, "Cupons" creates `BEMVINDO10` (10 percent); on the kiosk the
guest types it in the basket, the total drops, the payment charges the lower total, and the
daily report shows the discount.

## 4. What the totem side does (Kai)

- Hides the six controls of the features left out: pace on the home page, the wait minutes on
  the store page, pace on the kitchen screen, force menu, close the day, cancel order. Done in
  COM-177: the `web` app reads `CORE_UNSERVED` (`pace,force-menu,close-day,cancel-order`) and
  leaves them out. When the Core API serves one of them, its name comes off that variable and the
  control is back, with no code change.
- After T1: points the `itodev` `web` app at the API and removes the mock's variables (already
  so on 28 Nov 2026).
- After each task: runs the flow on `itodev` with one login per role and reports what passed.

## 5. Not verified

- The API and its tests were not run on Kai's machine (no JDK 27 there). Everything above comes
  from reading the code, the contract and the mock.
