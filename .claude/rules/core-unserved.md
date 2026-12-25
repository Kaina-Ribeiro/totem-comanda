---
paths:
  - 'apps/web/src/lib/core/**'
  - 'apps/web/src/app/admin/**'
  - 'apps/web/src/components/admin/**'
  - 'apps/web/src/app/kitchen/**'
  - 'apps/web/src/components/kitchen/**'
  - 'apps/web/src/app/kiosk/**'
  - 'apps/web/src/components/kiosk/**'
---

# The Core API today and what it does not serve yet (`CORE_UNSERVED`)

**Core API (28 Nov 2026):** Bruno's first cut is running on `itodev` (app `comanda/itodev/core-api`)
and the `itodev` `web` app points at it; prod still runs on the mock. It serves 45 of the 66
operations: the order flow (menu, basket, simulated payment, order, kitchen, daily report) and the
menu editor passed there end to end. Left for the first version, on Bruno's side: badges, device
management and coupons (`docs/plans/core-api-first-version.md`). Left out of the first version
(Kai and Bruno, 28 Nov 2026): store pace, forcing a menu, closing the day and owner cancel; the app
hides their controls where `CORE_UNSERVED` names them (below).

- What the Core API does not serve yet (COM-177): `CORE_UNSERVED` lists it, by environment
  (`src/lib/core/served.ts`: `pace`, `force-menu`, `close-day`, `cancel-order`, `tables`, `attract`,
  `take-out`, `option-kinds`, `stream`, `environments`, separated by commas), and the app leaves those controls out instead of showing buttons that fail. Nothing is
  deleted: unset (the mock, prod today) every screen is whole, and taking a name off the list
  brings its controls back. Read it with `isServed()` on the server, per request (after `asOwner`,
  `asDevice` or `connection()`), never in a prerendered shell: the build has no such variable.
  A client component gets the answer as a prop (`KitchenBoard`'s `unserved`). A new control for an
  operation the Core API lacks goes behind a name in that list, not behind a new variable.
- `take-out` (contract 2.3.0): while listed, every kiosk order is `DINEIN` (no choice screen, the pill
  does not switch), the item form hides "Preço para levar" (items, combos, sizes) and the report hides
  "Para levar" and never reads `takeOutCount` / `takeOutRevenue` (a Core API without 2.3.0 does not
  send them). The kitchen's "PARA LEVAR" strip has no gate: it shows whenever an order says `TAKE_OUT`.
  itodev's `web` listed it from 9 Dec 2026; on 10 Dec 2026 it was no longer listed.
- `option-kinds` (contract 2.4.0, COM-208): while listed, the kiosk keeps writing "sem X" in
  `specialNotes` (`removedNote` from `kiosk-gate.tsx` to `toOrderItems`), because that Core API sends
  no `CheckItem.removed`. Nothing else reads it: the kiosk's "Com:"/"Sem:" read the menu, and the
  kitchen follows `modifierType`/`removed` whenever a line has them. itodev's `web` lists it since
  10 Dec 2026 (`pace,force-menu,close-day,cancel-order,tables,option-kinds`); take it off only after
  the waiter app sends kept ingredients and the itodev Core API serves 2.4.0 (design 3.4, step 4).
- `stream` (`GET /v2/kitchen/stream`, COM-211): Bruno's first cut has no kitchen event stream, so
  `/api/kitchen/stream` answered 502 on every try and the kitchen header said "Reconectando…
  atualiza a cada 2 s" all day. While listed the kitchen never opens the stream: it polls every 2 s
  from the start and the header says "Atualiza a cada 2 s" on a calm chip. A stream that is served
  and drops still shows "Reconectando…". itodev's `web` lists it since 10 Dec 2026.
- `environments` (contract 2.6.0, COM-222): while listed there is no "Ambientes" menu entry,
  `/admin/ambientes` is a 404, the item forms have no "Ambientes" card and `loadCatalogue()` never
  calls `listEnvironments`. A save without the card keeps the item's `environmentIds`.
