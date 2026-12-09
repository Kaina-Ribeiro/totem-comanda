# Take-out: contract 2.3.0 notes for the totem (from the Core API side)

Applied in COM-203.

Date: 2026-12-09. Status: proposed by Bruno from the Core API planning (feature 013). The contract
changes need Kai's approval as usual: both partners approve 2.3.0.

For: the session (and Kai) implementing `2026-12-09-casa-do-pastel-totem-comanda-design.md` in
`totem-comanda`. Source on the Core API side: `specs/013-take-out-orders/` in the `api` repository
(`contracts/openapi-2.3.0-delta.md`, `spec.md`). This note repeats what you need, so you do not have
to open it.

## 1. Summary

- The totem design and the Core API plan agree. Section 5.1 is shared word for word by both designs.
- Section 5.1 needs three corrections (section 2 below).
- The 2.3.0 `openapi.yaml` needs six more wording fixes that 5.1 does not name, because they become
  false after 2.3.0 (section 3).
- The mock (`mock/v2`) should follow the corrected rules (section 4).
- Nothing in the kiosk journey, BFF calls, kitchen, back office or report UI needs to change.

## 2. Three corrections to 5.1

### 2a. `POST /v2/discounts/cancel` does not answer 422

- 5.1 now: `totals`, `discounts/apply`, `discounts/cancel` and `orders` accept `DINEIN` and
  `TAKE_OUT`; "anything else stays `422 ORDER_TYPE_UNAVAILABLE`".
- New rule: the `422` is only for `totals`, `discounts/apply` and `orders`. Take `discounts/cancel`
  out of that list.
- Why: cancel never documented a 422 (only 204, 401, 404). The Core API re-prices the stored basket
  and ignores the request's `orderType`. 2.3.0 keeps that: no new response.
- Effect on the kiosk: none. It may keep sending the type on cancel; it is ignored.

### 2b. "Any other value" on the menu

- 5.1 now: on `GET /v2/menus/active`, "any other value is `422 ORDER_TYPE_UNAVAILABLE`".
- New rule: "any other value" means any other `OrderType` enum value (`PICKUP`, `DELIVERY`,
  `PAY_AT_TABLE`, `DRIVE_THRU`, `DELIVEROO`): `422 ORDER_TYPE_UNAVAILABLE`.
- A string that is not an `OrderType` value at all is `422 VALIDATION_FAILED`, the existing behaviour
  for a malformed query value (like a bad `language`). Not a new rule.

### 2c. The order's type is the charged type

- 5.1 now: "the order takes its type from the stored basket"; a different request type is
  `409 BASKET_CHANGED`.
- New rule: the order takes the type that was charged. The type is fixed when the payment session is
  created (`POST /v2/payments`). Pricing the basket again afterwards does not change the paid
  order's type.
- `POST /v2/orders` with an `orderType` different from the charged type is `409 BASKET_CHANGED`. This
  includes a replay for a basket that already has an order (the `200` case).
- Why: the guest was charged for one type; an order of another type would show the wrong price on
  paper, in the kitchen and in the report. It also covers the order the API places itself after the
  payment notification.
- Effect on the kiosk: none. It matches the totem's own rule (type fixed once checkout opens, pill
  only on the menu and basket screens), so a conforming kiosk never hits it.

## 3. Wording fixes in `openapi.yaml` for 2.3.0

Six places 5.1 does not name, taken from "every place that says must be `DINEIN`" and "the pilot
wording":

| # | Location | Old text | New text |
|:--|:--|:--|:--|
| 1 | `info.description`, pilot wording | "for the dine-in pilot (`docs/pilot-v2/SPEC.md`)" | reword so it no longer says the contract is for a dine-in-only pilot |
| 2 | `info.description`, conventions | "Every order is `DINEIN`." | "Every order is `DINEIN` or `TAKE_OUT`." |
| 3 | `createTotals` description | "the product's price (`dineInPriceOverride` when set)" | "the product's price for the order type (`dineInPriceOverride` for `DINEIN`, `takeOutPriceOverride` for `TAKE_OUT`, `price` when the override is absent)"; add that each call stores the basket's order type, replacing the previous one, and that the type is fixed when the payment is started |
| 4 | `BasketRejected` response | "`ORDER_TYPE_UNAVAILABLE` (anything but DINEIN)" | "(anything but `DINEIN` or `TAKE_OUT`)"; used by totals, apply and orders |
| 5 | `dineInPriceOverride` description | ends with "The only override the pilot uses." | drop that sentence |
| 6 | `StoreConfigurationResponse` description | "The dine-in / take-out toggles are gone (dine-in only)." | the toggles stay gone (opening is driven by menu schedules); the kiosk offers both types when the Core API serves them |

Other items from the Core API delta, useful to whoever edits the file:

- `info.version`: `2.2.0` -> `2.3.0`. Conventions: say `GET /v2/menus/active` returns an `ETag` per
  order type.
- `getActiveMenu` query parameter `orderType`: schema `allOf: [OrderType]` with `default: DINEIN`,
  placed after `language` and before `If-None-Match`. In OpenAPI 3.0 siblings of a `$ref` are ignored,
  so a bare `$ref` cannot carry the default; `allOf` is the shape. It generates
  `@RequestParam(value = "orderType", required = false, defaultValue = "DINEIN")`.
- `getActiveMenu` description: `DINEIN` and `TAKE_OUT` accepted; `displayPrice` and `ETag` are for
  that type; no `orderType` means the `DINEIN` answer, as in 2.2.0. New `422` response
  (`application/problem+json`).
- `submitOrder` description: replace "`orderType` must be `DINEIN` (`422 ORDER_TYPE_UNAVAILABLE`
  otherwise)" with the rule of 2c: the order takes the charged type, re-pricing afterwards does not
  change it, `DINEIN` or `TAKE_OUT` else `422`, a different type is `409 BASKET_CHANGED` (also on a
  replay). The `409` response already lists `BASKET_CHANGED`; no new response.
- `SubmitOrderResponse.orderType` description: the type the order was placed with; orders from
  before 2.3.0 and every table order are `DINEIN`. The property is already required.
- `takeOutPriceOverride` (`PosEntityItemFields`): "Not used in the pilot." -> "Price for take-out
  orders; `price` when absent." Type, `minimum: 0` and `nullable` stay. `deliveryPriceOverride` stays.
- `DailyReport`: add `takeOutCount` (`integer`) and `takeOutRevenue` (`Money`), both added to
  `required` and to `properties`.
- `OrderType` description: "MODELS 8.1. The pilot accepts only `DINEIN` (SPEC D-7)." -> "MODELS 8.1.
  The kiosk accepts `DINEIN` and `TAKE_OUT`." The enum does not change.
- `LightMenuItem` does not gain `takeOutPriceOverride` (it only echoes an availability toggle).
- No new schema, enum value, operation or error code. `contract/waiter.yaml` does not change.

## 4. Mock (`mock/v2`) rules to match the Core API

- Menu: `422 ORDER_TYPE_UNAVAILABLE` only for other `OrderType` enum values; `VALIDATION_FAILED` for
  a string that is not an enum value. No `orderType` means `DINEIN`.
- Totals, `discounts/apply` and `orders`: `422 ORDER_TYPE_UNAVAILABLE` for unsupported types.
- `discounts/cancel`: ignores the request's type, never `422`.
- Each totals call replaces the stored basket's type.
- The payment session snapshots the basket's type when it is created.
- The order takes the charged type. `409 BASKET_CHANGED` when the request's type differs, also on a
  replay of an already placed basket.
- Order answers, kitchen list and status changes return the stored type. Table orders are `DINEIN`.
- Daily report: `takeOutCount` and `takeOutRevenue` count take-out orders, excluding cancelled ones.

## 5. Confirmed as matching (no action)

- The menu per type has its own `ETag`, so the BFF cache key with `orderType` is right.
- The Core API menu answer keeps every entity's `takeOutPriceOverride` and `dineInPriceOverride` as
  stored. So `readMenu` can use `takeOutPriceOverride ?? price` per item, option and size. Product
  `displayPrice` is already for the requested type.
- Switching the type re-prices through `POST /v2/totals` and keeps the coupon.
- The kitchen strip reads `orderType`.
- Back office editing `takeOutPriceOverride` on items, combos and sizes: the Core API already accepts
  and validates it on every item kind, options included.
- The report fields, the `CORE_UNSERVED` `take-out` gate and the order of work.
- The "PARA LEVAR" line on the Mercado Pago Point paper is Core API only.

## 6. Notes (no action required)

- `GET /v2/orders/{number}` is in 5.1's list of answers that return `orderType`, but the Core API
  does not serve it (`501`). The kiosk does not call it today.
- If the kiosk ever sent an order whose type differs from the charged one, the `409 BASKET_CHANGED`
  would repeat after its usual re-price-and-confirm, because re-pricing does not change the charged
  type. Only a kiosk bug can cause it, since the type is fixed at checkout.
