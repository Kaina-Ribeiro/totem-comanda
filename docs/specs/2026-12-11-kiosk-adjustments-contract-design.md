# Kiosk adjustments: contract part (shared contract 2.4.1)

Date: 2026-12-11. Status: draft, waiting for approval.
Contract: `totem-comanda/contract/openapi.yaml` (owned by the totem repository; Bruno and Kai approve),
copied to `api/contract/openapi.yaml`. Companion documents: the totem at
`totem-comanda/docs/specs/2026-12-11-kiosk-adjustments-totem-design.md` (the screen that needs this),
the Core API at `api/specs/2026-12-11-kiosk-adjustments-api-design.md` and the waiter app at
`comanda_app/docs/specs/2026-12-11-kiosk-adjustments-waiter-design.md`.

## 1. Intent

Bruno wants the kiosk basket ("Seu pedido") to show the bill of each line: the item's own price,
plus each extra, giving the line's total. Today a parmegiana with extras shows only "R$ 45,90", and
the guest cannot tell the dish's price (R$ 36,90) from what the extras add.

The kiosk must not compute prices (CLAUDE.md: prices are decided only by the Core API). Every
number of that bill is already in `POST /v2/totals`: the product line's `price`, each option line's
`total`, and the product line's `total`. What is missing is the contract saying what `CheckItem.price`
means. It has no description of its own; MODELS 9.1 says only "Price of one unit", which does not
say whether the options are included. The Core API and the totem mock already agree on the meaning
(below); this change writes it down so the kiosk can rely on it.

Bruno said the contract may change (11 Dec 2026).

## 2. Goals, non-goals, anti-goals

Goals:

- `CheckItem.price` described: the unit price of the line's own entity, without its options.
- The relation between `price`, the option lines' `total` and the line's `total` written down, so a
  client can lay the numbers side by side.

Non-goals:

- A new field (for example "price before extras"). Considered and dropped (section 5).
- Any change to what the Core API or the mock returns.
- The waiter contract (`api/contract/waiter.yaml`): it reuses `CheckItem` with a `$ref`, so the
  description reaches it with no edit and no version change.

Anti-goals:

- A client computing a price from these numbers. The description says they are for display.

## 3. The change

Version **2.4.1** (patch: description only; `contract/README.md`: "patch for docs and examples").

`CheckItem.price` gets a description:

> Price of one unit of this line's own entity, without its option lines (`modifiers`): the
> product's price for the order type, or the option's price. `0` on a `SIZED_ITEM`: its size is an
> option line that carries the full price. A line's `total` is (`price` + the `total` of each of
> its option lines) × `quantity`, at every depth. Clients may show these numbers side by side (the
> kiosk basket shows the bill of a line) but never compute a price from them.

The `CheckItem` description's first sentences may point to it ("A product line's `total` includes its
options; ... `price` is the line's own share, see `price`"). Exact wording is the builder's.

Also:

- `info.version` 2.4.0 → 2.4.1 and the version line of `contract/README.md`.
- `apps/web/src/lib/core-api.d.ts` regenerated (`npm run gen:api`): the description becomes a doc
  comment; no type changes.
- `npx @redocly/cli lint contract/openapi.yaml` passes.
- The same file copied to `api/contract/openapi.yaml` (the Core API part).

## 4. What already holds (checked 11 Dec 2026)

- Core API (`BasketPricer.PricedUnit.asLine`): `price` = `entity.ownPrice()`, which is the item's price
  for the order type (`OrderTypes.priceFor`) and `0` for a `SIZED_ITEM` (`PricingMenu.addItem`). The
  unit price is `ownPrice` plus each option line's `total`; the line's `total` is that times
  `quantity`. Removed ingredients do not change the price.
- Totem mock (`mock/v2/pricing.ts`): `price: toBrl(own(e))`, with `ownPriceCents` returning `0` for a
  `SIZED_ITEM` and the order type's price otherwise. Same sums.
- Neither client of `comanda_app` reads `CheckItem.price` (the waiter app reads `price` only on menu
  items, `pos_menu_dto.dart`; the QR menu does not price baskets).

## 5. Approaches considered (chosen: A, by Bruno)

- **A. Describe `price`.** No behaviour change, no deploy order, nothing gated. Chosen.
- B. A new field on the product line ("price before extras"), computed by the Core API. Needs Core API
  code, a minor version, a `CORE_UNSERVED` name and a deploy order, to deliver a number the kiosk can
  already lay out from today's fields.
- C. The kiosk computes "total minus extras". Breaks the rule that prices come only from the Core API.

## 6. Rollout

None needed: both implementations already return these values. Merge the contract PR in the totem's
open release line (`release/v0.12` today), copy the file to the Core API repository, and the totem
work that reads it (the bill) can ship in any order with the Core API.

## 7. Left to the builder

- Exact wording of the two descriptions.
- Ticket number (next free after COM-212) and the branch, per the totem's release flow.
