# Totem: support for the waiter app

Date: 2026-11-28. Status: draft, waiting for approval.

Related designs, one per repository and owner:

- This file: shared contract, kitchen and back office changes (Kai).
- `../core-api/specs/2026-11-28-waiter-app-design.md`: Core API changes (Bruno).
- `../comanda_app/docs/specs/2026-11-28-core-api-integration-design.md`: QR menu and waiter app changes (Luiz).

## 1. Intent

Comanda has a second front end, `comanda_app` by Luiz: a QR code menu and a waiter and cashier app. It runs on the same Core API and the same store as the totem. Waiters send orders to a table's check, and the check is paid when it closes. For this to work with the totem:

- table orders must reach the same kitchen screen, showing their table;
- the owner must register the store's tables in the back office.

This needs a change to the shared contract, which both partners approve, and changes in the kitchen screen, the back office and the mock.

## 2. Goals, non-goals, anti-goals

Goals:

- A pull request with the contract changes, version `2.1.0` (section 4), written by Kai and approved by Bruno.
- Kitchen: a table order shows "Mesa N" with its number, enters the first column, moves like any order, and its history says "Lançado pelo garçom".
- Back office: a "Mesas" page to see and change the store's tables.
- The stateful mock (`apps/web/mock/v2`) follows the new contract, so the totem still runs against it.

Non-goals:

- Anything about checks, or how tables paid, in the back office. A report by payment method can come later.
- Staff management.
- Kiosk changes. The kiosk does not change.

Anti-goals:

- The totem computing anything about tables or checks.
- A different look for table orders in the daily report.

## 3. Approaches considered

Decided with Bruno; the backend design has the full table.

| Decision | Options | Picked | Effect here |
|:--|:--|:--|:--|
| Where the waiter operations live | (A) a contract of their own in the Core API repository; (B) this contract | (A) | This contract only gains what the kitchen and the back office need. The totem generates nothing for the waiter app. |
| Status of a new table order | (a) a new `PLACED`; (b) reuse `PAID` | (a) | `PAID` would be false for an order paid later. The kitchen treats `PLACED` like `PAID`. |

## 4. Contract changes (`contract/openapi.yaml`, version 2.1.0)

1. Tables, owner token:
   - `listTables`, `GET /v2/admin/tables`: answers `TableList`, `{ "tables": [ { "number": "1" }, ... ] }`, sorted by number as an integer.
   - `replaceTables`, `PUT /v2/admin/tables`: takes a `TableList` and replaces the whole list; answers the saved list.
   - `number` is text with digits only, `^[1-9][0-9]{0,3}$`, because the waiter app's keypad is numeric. A bad number or a repeated one is `422 VALIDATION_FAILED`.
   - Removing a table that has an open check is `409 TABLE_HAS_OPEN_CHECK`, and nothing is saved. `errors[]` has one entry per such table, with the table number in `field`.
2. `OrderStatus` gains `PLACED`: a table order sent by a waiter, paid when its check closes. Its description changes from "An order exists only once paid" to say that a kiosk order starts as `PAID` and a table order as `PLACED`.
3. Kitchen moves: `PLACED` → `PREPARING` and `PLACED` → `READY`, as for `PAID`. `listKitchenOrders` with `open` returns `PLACED`, `PAID`, `PREPARING` and `READY`.
4. `OrderStatusChange.by` gains `WAITER`.
5. `SubmitOrderResponse` gains `tableNumber` (`x-comanda`, optional): the table of a table order, absent for kiosk orders.
6. `ProblemCode` gains `TABLE_NOT_FOUND`, `CHECK_NOT_FOUND`, `CHECK_CHANGED` and `TABLE_HAS_OPEN_CHECK`. The first three are used only by the waiter contract. They live here because the waiter contract reuses `Problem`.
7. The description's "This is the only contract" changes: the waiter app has its own contract in the Core API repository (`contract/waiter.yaml`), which reuses schemas from this one (`MenuResponse`, `OrderItem`, `CheckItem`, `OrderStatus`, `Problem`). Changing a reused schema affects both.
8. `basketId` is optional on `SubmitOrderResponse`: present on kiosk orders, absent on table orders, which have no basket. `TotalsResponse` keeps it required, so the kiosk does not change. Kai picks how to restructure the schema.
9. `cancelOrder` refuses a table order with `409 INVALID_STATUS_TRANSITION`: a sent table order cannot be cancelled. `closeKitchenDay` also moves `PLACED` orders to `NOT_COLLECTED`. The Core API does not serve either operation in this cut (its buttons stay hidden, Core API first cut design, section 11), so these are the contract rules for later.
10. The kitchen stream (not served in this cut) announces a new table order with the same `order.paid` event. Its description becomes "an order reached the kitchen".

## 5. Kitchen

- `PLACED` behaves like `PAID` everywhere the board uses `PAID`:
  - the first column (`apps/web/src/lib/kitchen/board.ts:6`);
  - the production counts (`apps/web/src/lib/kitchen/production.ts:28`);
  - the new-order alert (`apps/web/src/components/kitchen/kitchen-board.tsx:139`);
  - the detail (`apps/web/src/lib/kitchen/detail.ts:46` and `:64`).
- When `tableNumber` is present, the card and the drawer show "Mesa N" next to the order number (`order-card.tsx`, `order-drawer.tsx`). The ready and collected messages name the table too, for example "Mesa 7, pedido 43 pronto" (`board.ts:79-80`). (My call on the wording.)
- History: `PLACED` by `WAITER` reads "Lançado pelo garçom".
- A table order cannot be cancelled: hide "Cancelar pedido" when `tableNumber` is present.
- `basketId` may be absent on kitchen orders. Nothing in the kitchen may depend on it.
- Regenerate `apps/web/src/lib/core-api.d.ts` from the new contract.

## 6. Back office: "Mesas" page

- A new page under `admin/(panel)/mesas`, with a link in the panel menu, loaded through `asOwner()` like the other pages.
- It shows the current tables (`listTables`).
- The owner can add one number, add a range (for example 1 to 20) and remove a number. "Salvar" sends the whole list (`replaceTables`).
- `409 TABLE_HAS_OPEN_CHECK`: show which tables still have an open check and cannot be removed (from `errors[].field`). Nothing was saved.
- `422 VALIDATION_FAILED`: show the bad numbers.
- The layout is Kai's call.
- The QR menu's server signs in as a seeded device, `MENU-QR-001`. Nothing to do for it here: the Core API answers `listDevices` with `[]` in this cut, so it never shows in the back office.

## 7. Mock

`apps/web/mock/v2` gains the tables (`listTables` and `replaceTables`, starting with 1 to 20), `PLACED`, `WAITER` and `tableNumber`. It has no waiter operations, because they are not in this contract. To see table orders on the kitchen board without the Core API, the mock can seed one `PLACED` order with a `tableNumber`. (My call.)

## 8. Testing

- Board: a `PLACED` order sits in the first column, fires the new-order alert and moves forward; the card shows "Mesa N"; the history label.
- "Mesas" page: load, add a range, remove, save, and the `409` and `422` messages.
- The contract check with Prism, as today.

## 9. Order of work

1. Write and open the contract pull request first. Bruno reviews and approves it, and the Core API builds against its branch until it merges.
2. Kitchen and "Mesas" page, against the mock.
3. Test against the real Core API once Bruno's work lands.

## 10. Left to Kai

- Page layout and wording.
- File layout.
