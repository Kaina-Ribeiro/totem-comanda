# Waiter App Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Table orders sent by the waiter app reach the totem's kitchen screen with their table, and the owner registers the store's tables in the back office.

**Architecture:** The shared contract goes to `2.1.0` (two owner operations for tables, `PLACED`, `WAITER`, `tableNumber`, optional `basketId` on orders). The stateful mock follows it. The kitchen maps a status to a board column in one place (`columnOf`), so `PLACED` sits wherever `PAID` sits. The "Mesas" page is a client editor over a pure list module, saved whole through one Server Action.

**Tech Stack:** OpenAPI 3.0.3, `openapi-typescript`, Prism, Next.js 16 (Server Actions), React 19, Tailwind v4, vitest.

**Spec:** `docs/specs/2026-11-28-waiter-app-support-design.md` (Kai's side). Bruno's side, for reference only: `../core-api/specs/2026-11-28-waiter-app-design.md`.

## Status

| Phase | Task | Status |
|:--|:--|:--|
| 1 · contract + mock (COM-179) | 1. Contract 2.1.0 | ✅ done |
| 1 | 2. Mock: tables, `PLACED`, table orders | ✅ done |
| 1 | 3. Smoke, docs, PR A | ✅ done (approved by Bruno and Luiz, Kai, 28 Nov 2026) |
| 2 · kitchen (COM-180) | 4. Kitchen rules | ✅ done |
| 2 | 5. Kitchen screens, PR B | ✅ done (PR B into `release/v0.8`) |
| 3 · back office (COM-181) | 6. Table list rules | ✅ done |
| 3 | 7. "Mesas" page, PR C | ✅ done (itodev `CORE_UNSERVED` gets `tables` from Kai's lead session) |
| 4 · real Core API | 8. Run on itodev against Bruno's cut | ⏳ blocked on Bruno |

One fresh session per phase. Phases 2 and 3 touch different files and can run in parallel.

## Global Constraints

- Release line: `release/v0.8` (the only open one, at `v0.8.2-rc` on 28 Nov 2026). Run `git fetch --all --tags` first.
- Three pull requests into `release/v0.8`, squash:
  - **PR A** `feat/COM-179-contract-waiter-support`, title `feat(COM-179): add tables and table orders to the contract`. **No auto-merge.** Pushing and opening it needs Kai's yes (contract rule); merging needs Bruno's approval.
  - **PR B** `feat/COM-180-kitchen-table-orders`, title `feat(COM-180): show table orders on the kitchen board`.
  - **PR C** `feat/COM-181-admin-tables`, title `feat(COM-181): add the tables page to the back office`.
- B and C are cut from A's branch while A is in review. They open only after A merges: `git rebase --onto origin/release/v0.8 feat/COM-179-contract-waiter-support`, then push, PR, squash auto-merge, delete the branch.
- Never edit `apps/web/src/lib/core-api.d.ts` by hand: `npm run gen:api`.
- Checks before every push, in `apps/web`: `npm run typecheck && npm run lint && npm test`. CI runs only lint and typecheck.
- Code, comments, commits, docs in English. UI copy in pt-BR. No new dependency.
- The kiosk does not change. The totem computes nothing about tables or checks. The daily report keeps its look.
- `number` of a table: `^[1-9][0-9]{0,3}$` (text, digits only).
- Kitchen look: tokens of `.kitchen-stage`, item names 30 px, main buttons at least 66 px, header fits 1280 px.
- Back office loading: data goes in `<Streamed fallback={<…Skeleton />}>`, never a bare `<Suspense>`.
- A control for an operation the Core API lacks goes behind a name in `CORE_UNSERVED` (`src/lib/core/served.ts`).
- Never report a UI change that was not seen rendered: kitchen at 1280 and 1920 px wide; back office at 375 / 768 / 1024 / 1440 px.

## Decisions this plan makes (Kai confirms; not in the spec)

1. **`basketId` restructure (spec 4.8):** a new base schema `OrderTotals` (the totals without `basketId`). `TotalsResponse = OrderTotals + required basketId`; `SubmitOrderResponse = OrderTotals + optional basketId + the order fields`. Bruno checks in PR A that his Java generator accepts it.
2. **`422` on `replaceTables`:** `errors[].field` is `tables[i].number` (index in the list sent), as in the existing `items[0].quantity` example. The spec only says "show the bad numbers".
3. **`x-phase: 6`** on the two new operations, and the description line gains "6 waiter app support (after the pilot)".
4. **Mock table orders:** not seeded at start (tests count open orders). `POST /__mock/table-orders` places one, and `npm run mock:orders -- 2 --table 7` calls it. In the mock a table "has an open check" from its first table order until the scenario resets.
5. **"Mesa N" on the card:** a strip under the coloured band, full width, 28 px bold. The band has no room at 1280 px next to "Novo" and "Atrasado, 12 min". In the drawer it is the first chip beside the number.
6. **`timesLine`** of a table order reads "Lançado pelo garçom às 10:30" (the spec names lines 46 and 64 only; "Pago no totem" would be false there).
7. **Back office wording (invented, Kai approves on the screenshots):** menu "Mesas" in group "Loja"; title "Mesas"; description "As mesas do salão. O app do garçom lança pedidos nelas."; "Adicionar mesa"; "Adicionar várias" with "De" and "até"; "Remover mesa 7"; "Nenhuma mesa cadastrada."; "Salvar"; the messages in Task 6.
8. **A range adds at most 200 tables at a time.**
9. **`tables` joins `CORE_UNSERVED`**, and itodev gets it until Bruno's cut is deployed, so the page does not show an error there.

## Review Focus

1. Kiosk (`PAID`) and table (`PLACED`) orders mixed in "Novos": one column, oldest `placedAt` first. → Task 4.
2. A status the app does not know (a later contract): the board drops the order instead of crashing on a missing label. → Task 4.
3. Range "1 a 20" when 5 and 12 already exist: only the missing ones are added, no duplicate, "2" sorts before "10". → Task 6.
4. Table numbers typed wrong ("07", "0", "7a", " 7 ", "10000", empty), a reversed range, a huge range: refused with a message, never sent. → Task 6.
5. A save refused with `409`: the list the owner edited stays on screen (not the server's), with the tables named. → Task 7.

---

## Phase 1 — contract and mock (PR A, COM-179)

### Task 1: Contract 2.1.0

**Files:**
- Modify: `contract/openapi.yaml`, `contract/README.md`
- Regenerate: `apps/web/src/lib/core-api.d.ts`
- Modify: `apps/web/src/lib/kitchen/detail.ts` (one line, keeps typecheck green)
- Add to git: `docs/specs/2026-11-28-waiter-app-support-design.md`, `docs/plans/waiter-app-support.md` (already written, untracked)

**Interfaces:**
- Produces (in `components["schemas"]`): `Table { number: string }`, `TableList { tables: Table[] }`, `OrderTotals`, `SubmitOrderResponse.tableNumber?: string`, `SubmitOrderResponse.basketId?: string`, `OrderStatus` with `"PLACED"`, `OrderStatusChange["by"]` with `"WAITER"`, `ProblemCode` with the four new codes. Paths: `GET` and `PUT /v2/admin/tables`.

- [x] **Step 1: Branch.** `git fetch --all --tags && git switch -c feat/COM-179-contract-waiter-support origin/release/v0.8` (the two untracked docs come along).

- [x] **Step 2: Edit `contract/openapi.yaml`.** Each line is one edit; keep "Go" wording as it is elsewhere.
  - `info.version: 2.1.0`.
  - `info.description`: replace "This is the only contract: …" with: this is the totem's contract; the waiter app has its own in the Core API repository (`contract/waiter.yaml`), which reuses `MenuResponse`, `OrderItem`, `CheckItem`, `OrderStatus` and `Problem` from this file, so changing one of them affects both. Add "6 waiter app support (after the pilot)" to the `x-phase` line.
  - New path `/v2/admin/tables`, tag `Admin`, `ownerAuth`, `x-phase: 6`:
    - `get`, `operationId: listTables`: `200 TableList`, sorted by number as an integer; `401`.
    - `put`, `operationId: replaceTables`: body `TableList`; `200 TableList` (the saved list); `401`; `409` `Problem` with an example (`code: TABLE_HAS_OPEN_CHECK`, `errors: [{ field: '7', message: … }]`) and the text "nothing is saved; one entry per table, the table number in `field`"; `422` `$ref ValidationFailed`, description says a bad or repeated number, `field` is `tables[i].number`.
  - New schemas, both `x-comanda: true`: `Table` (`required: [number]`, `number: { type: string, pattern: '^[1-9][0-9]{0,3}$', example: '7' }`) and `TableList` (`required: [tables]`, `tables: array of Table`).
  - New schema `OrderTotals` (`x-comanda: true`): today's `TotalsResponse` properties without `basketId`, `required: [subTotal, tax, total]`.
  - `TotalsResponse`: `allOf: [OrderTotals, { required: [basketId], properties: { basketId } }]`, same description.
  - `SubmitOrderResponse`: `allOf: [OrderTotals, { … }]`; the object keeps today's `required` list and gains `basketId` (string, "Present on kiosk orders, absent on table orders") and `tableNumber` (string, same pattern, `x-comanda: true`, "The table of a table order; absent on kiosk orders"). `history` description: "Starts with PAID (kiosk) or PLACED (table)".
  - `OrderStatus`: `enum: [PLACED, PAID, PREPARING, READY, COLLECTED, NOT_COLLECTED, CANCELLED]`; description: a kiosk order starts as `PAID`; a table order, sent by a waiter and paid when its check closes, starts as `PLACED`.
  - `OrderStatusChange.by`: `enum: [KIOSK, KITCHEN, OWNER, SYSTEM, WAITER]`; description adds "WAITER for a table order".
  - `ProblemCode`: append `TABLE_NOT_FOUND`, `CHECK_NOT_FOUND`, `CHECK_CHANGED`, `TABLE_HAS_OPEN_CHECK`; description adds that the first three are used only by the waiter contract.
  - `listKitchenOrders`: "`open` (default): PLACED, PAID, PREPARING and READY orders".
  - `updateKitchenOrderStatus`: "Forward: PLACED or PAID → PREPARING → READY → COLLECTED (PLACED → READY and PAID → READY are allowed too)".
  - `closeKitchenDay`: "Moves every PLACED, PAID, PREPARING and READY order".
  - `cancelOrder`: add "A table order (`tableNumber` present) cannot be cancelled: `409 INVALID_STATUS_TRANSITION`"; the `409` description names it too.
  - `streamKitchenEvents`: "`event: order.paid`: an order reached the kitchen (a paid kiosk order or a table order)". The event name does not change.
  - New example `PlacedTableOrder` beside `PlacedOrder`: no `basketId`, `tableNumber: '7'`, `status: PLACED`, `history: [{ status: PLACED, by: WAITER }]`.

- [x] **Step 3: Lint.** `npx @redocly/cli lint contract/openapi.yaml` → no errors.

- [x] **Step 4: Regenerate and fix types.** In `apps/web`: `npm run gen:api`. In `src/lib/kitchen/detail.ts`, `BY` gains `WAITER: " pelo garçom"`. Run `npm run typecheck`; fix only what the new types break (expected: nothing else in `src`; the mock is Task 2).

- [x] **Step 5: `contract/README.md`.** Version `2.1.0`, 66 operations (two places), the two-contract note, and in "what the Core API must do": tables (whole-list replace, `409` saves nothing), `PLACED` moves, `tableNumber` on kitchen orders, no cancel for table orders.

- [x] **Step 6: Commit.** `git add contract docs apps/web/src/lib && git commit -m "feat(COM-179): add tables and table orders to the contract"`

### Task 2: Mock follows the contract

**Files:**
- Create: `apps/web/mock/v2/tables.ts`, `apps/web/mock/v2/tables.test.ts`
- Modify: `apps/web/mock/v2/state.ts`, `apps/web/mock/v2/orders.ts`, `apps/web/mock/v2/orders.test.ts`, `apps/web/mock/v2/routes-admin.ts`, `apps/web/mock/server.ts`, `apps/web/mock/seed-orders.ts`

**Interfaces:**
- Consumes: Task 1's types through `S` (`mock/v2/http.ts`).
- Produces:
  - `v2().tables: string[]` (seeded `"1"` … `"20"`), `v2().openChecks: Set<string>`; `StoredOrder.deviceId: string | null`.
  - `tables.ts`: `listTables(): S["TableList"]`, `replaceTables(body: unknown): Reply`.
  - `orders.ts`: `placeTableOrder(tableNumber: string, items: S["OrderItem"][], at?: Date): Reply` (`201` with the order; `404 TABLE_NOT_FOUND` for an unknown table).
  - Control: `POST /__mock/table-orders` body `{ "tableNumber": "7", "items": [OrderItem] }`.
  - Script: `npm run mock:orders -- 2 --table 7`.

- [x] **Step 1: Failing tests.** `mock/v2/tables.test.ts` (set up as `orders.test.ts` does):

```ts
it("starts with tables 1 to 20, sorted as integers", () => {
  expect(listTables().tables.map((t) => t.number)).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
});
it("replaces the whole list and answers it sorted", () => {
  const reply = replaceTables({ tables: [{ number: "10" }, { number: "2" }] });
  expect(reply).toMatchObject({ status: 200, body: { tables: [{ number: "2" }, { number: "10" }] } });
});
it.each(["0", "07", "7a", "", "10000"])("refuses the number %j", (number) => {
  expect(replaceTables({ tables: [{ number: "1" }, { number }] })).toMatchObject({
    status: 422,
    body: { code: "VALIDATION_FAILED", errors: [{ field: "tables[1].number" }] },
  });
  expect(listTables().tables).toHaveLength(20);
});
it("refuses a repeated number", () => {
  expect(replaceTables({ tables: [{ number: "3" }, { number: "3" }] })).toMatchObject({ status: 422 });
});
it("refuses to remove a table with an open check, and saves nothing", () => {
  placeTableOrder("7", items);
  expect(replaceTables({ tables: [{ number: "1" }] })).toMatchObject({
    status: 409,
    body: { code: "TABLE_HAS_OPEN_CHECK", errors: [{ field: "7" }] },
  });
  expect(listTables().tables).toHaveLength(20);
});
```

  And in `mock/v2/orders.test.ts`:

```ts
it("a table order is PLACED by WAITER, with its table and no basket", () => {
  const reply = placeTableOrder("7", items);
  expect(reply).toMatchObject({
    status: 201,
    body: { status: "PLACED", tableNumber: "7", version: 1, history: [{ status: "PLACED", by: "WAITER" }] },
  });
  expect(reply.body).not.toHaveProperty("basketId");
  expect(openOrders().map((o) => o.status)).toContain("PLACED");
});
it("an unknown table is TABLE_NOT_FOUND", () => {
  expect(placeTableOrder("99", items)).toMatchObject({ status: 404, body: { code: "TABLE_NOT_FOUND" } });
});
it("a table order moves like a paid one and shares the daily numbers", () => {
  // one kiosk order, then a table order: consecutive customerCheckNumbers (the mock starts at "42")
  // PLACED → READY is allowed; PLACED → COLLECTED is INVALID_STATUS_TRANSITION
});
it("a table order cannot be cancelled; closing the day takes it", () => {
  // cancelOrder(number) → 409 INVALID_STATUS_TRANSITION; closeDay() counts it
});
```

- [x] **Step 2: Run.** `npm test -- mock/v2` → the new tests fail (`listTables` not defined).

- [x] **Step 3: Implement.**
  - `state.ts`: the two fields in `seed()`; `deviceId: string | null` on `StoredOrder`.
  - `tables.ts`: `replaceTables` checks, in this order: body shape and every number against the pattern and for repeats (`422`, one `errors` entry per bad index); removed tables in `openChecks` (`409`, one entry per table, `field` = the number); then saves sorted by `Number`.
  - `orders.ts`: `OPEN` gains `PLACED`; `FORWARD.PLACED = ["PREPARING", "READY"]`; `cancelOrder` answers `409 INVALID_STATUS_TRANSITION` when the order has a `tableNumber`; `placeTableOrder` prices the lines in pt-BR the way `createTotals` does but stores no basket, drops `basketId` from the totals, takes the next number from `nextCheckNumber`, adds the table to `openChecks`, and broadcasts `order.paid`.
  - `routes-admin.ts`: `GET` and `PUT /v2/admin/tables` behind `owner(...)`.
  - `server.ts`: the control route (400 `{ error }` when `tableNumber` or `items` is missing) and its line in the header comment.
  - `seed-orders.ts`: `--table N` sends the same plain item to the control route instead of paying; prints `#43 (mesa 7)`. Update the header comment.

- [x] **Step 4: Run.** `npm test -- mock/v2` → pass. `npm run typecheck` → pass.

- [x] **Step 5: Commit.** `git commit -am "feat(COM-179): serve tables and table orders in the mock"` (add the two new files).

### Task 3: Smoke, docs, PR A

**Files:**
- Modify: `apps/web/mock/smoke.ts`, `apps/web/src/lib/core/served.ts` (comment "64" → "66"), `CLAUDE.md`, `README.md`

- [x] **Step 1: `smoke.ts`,** in the owner block: `GET /v2/admin/tables` 200; `PUT` the same list 200; `PUT` with `{ number: "0" }` 422; `control("/table-orders", …)` for table 7; `GET /v2/kitchen/orders` 200; move that order `PREPARING` 200; `PUT` a list without 7 → 409; `POST /v2/admin/orders/{number}/cancel` → 409.

- [x] **Step 2: Run through Prism.** Terminal 1: `npm run mock`. Terminal 2: `npm run mock:smoke` → "all operations answered", no `sl-violations` line.

- [x] **Step 3: `CLAUDE.md` and `README.md`.**
  - Intro: the waiter app and the table QR menu are a second front end, `comanda_app` by Luiz, on the same Core API, with its own contract in the Core API repository (28 Nov 2026). They leave the "after the pilot" and "out of scope" lists; checks and staff stay out of this repository.
  - "Where it stands": contract `2.1.0`, 66 operations; "45 of the 66".
  - Contract rules: a kiosk order starts `PAID`, a table order `PLACED` with `tableNumber` and no `basketId`.
  - Commands: `npm run mock:orders -- 2 --table 7` and the control route.
  - `README.md`: the same command where `mock:orders` is listed.

- [x] **Step 4: Checks.** `npm run typecheck && npm run lint && npm test` → all pass.

- [x] **Step 5: Commit and stop for Kai.** `git commit -am "docs(COM-179): describe the waiter app support"`. Show Kai the contract diff. With his yes: push, open PR A into `release/v0.8` (description = spec section 4 item by item, plus decisions 1–4 above for Bruno), no auto-merge. Report the PR link.

---

## Phase 2 — kitchen (PR B, COM-180)

Branch: `git switch -c feat/COM-180-kitchen-table-orders feat/COM-179-contract-waiter-support`.

### Task 4: Kitchen rules

**Files:**
- Modify: `apps/web/src/lib/kitchen/board.ts`, `order.ts`, `detail.ts`, `production.ts`
- Test: the matching `*.test.ts` in the same folder

**Interfaces:**
- Consumes: `KitchenOrder` with `tableNumber?: string`, statuses with `"PLACED"`.
- Produces:
  - `board.ts`: `type Column = (typeof COLUMNS)[number]`; `columnOf(status: KitchenOrder["status"]): Column | null` (`PLACED` and `PAID` → `"PAID"`, `PREPARING`, `READY` → themselves, anything else → `null`). `COLUMNS` and `NEXT_STATUS` keep their keys.
  - `order.ts`: `tableLabel(order: KitchenOrder): string | null` (`"Mesa 7"`); `orderLabel(order: KitchenOrder): string` (`"Mesa 7, pedido 43"` or `"Pedido 43"`).

- [x] **Step 1: Failing tests.**

```ts
// board.test.ts
it("maps a status to its column", () => {
  expect(columnOf("PLACED")).toBe("PAID");
  expect(columnOf("PAID")).toBe("PAID");
  expect(columnOf("READY")).toBe("READY");
  expect(columnOf("COLLECTED")).toBeNull();
  expect(columnOf("LATER_STATUS" as never)).toBeNull();
});
it("keeps kiosk and table orders in one column, oldest first", () => {
  let board = applyOrder([], order("43", "PAID", "2026-10-30T12:05:00Z"));
  board = applyOrder(board, order("44", "PLACED", "2026-10-30T12:04:00Z"));
  expect(board.map((o) => o.number)).toEqual(["44", "43"]);
});
it("drops an order whose status it does not know", () => {
  expect(applyOrder([], order("45", "LATER_STATUS", "2026-10-30T12:04:00Z"))).toEqual([]);
});
it("names the table in the ready and collected messages", () => {
  const table = (status: string) => ({ ...(order("43", status, "2026-10-30T12:04:00Z") as object), tableNumber: "7" }) as never;
  expect(movedLabel(table("READY"))).toBe("Mesa 7, pedido 43 pronto");
  expect(movedLabel(table("COLLECTED"))).toBe("Mesa 7, pedido 43 retirado");
  expect(movedLabel(order("43", "READY", "2026-10-30T12:04:00Z"))).toBe("Pedido 43 pronto");
});

// order.test.ts
expect(tableLabel(order([]))).toBeNull();
expect(tableLabel({ ...order([]), tableNumber: "7" })).toBe("Mesa 7");
expect(orderLabel({ ...order([]), tableNumber: "7", customerCheckNumber: "43" })).toBe("Mesa 7, pedido 43");

// detail.test.ts
const placed = { status: "PLACED", at: at("10:30"), by: "WAITER" } as const;
expect(changeLabel(placed, undefined)).toBe("Lançado pelo garçom");
expect(changeLabel({ status: "PREPARING", at: at("10:33"), by: "KITCHEN" }, placed)).toBe("Começou na cozinha");
const table = order({ status: "PLACED", tableNumber: "7", history: [placed] });
expect(timesLine(table)).toBe("Lançado pelo garçom às 10:30");
expect(historyRows(table, Date.parse(at("10:33"))).at(-1)).toMatchObject({ time: "Agora", label: "3 min esperando" });

// production.test.ts: an order("1", "PLACED", [line]) counts in scope "new" and in scope "open"
```

- [x] **Step 2: Run.** `npm test -- src/lib/kitchen` → the new assertions fail.

- [x] **Step 3: Implement.**
  - `board.ts`: `columnOf`; `applyOrder` drops when `columnOf(order.status) === null`; `movedLabel` builds on `orderLabel` (lower-case "pedido" after a table, as the tests show).
  - `detail.ts`: `RANK.PLACED = 0`; first entry: `PLACED` → "Lançado pelo garçom", `PAID` → "Pago no totem"; the "Agora" row when `columnOf(order.status)` is `"PAID"` or `"PREPARING"`; `timesLine` starts with "Lançado pelo garçom às" when the order has a `tableNumber`.
  - `production.ts`: filter by `columnOf(o.status)` instead of `o.status`.

- [x] **Step 4: Run.** `npm test -- src/lib/kitchen` → pass.

- [x] **Step 5: Commit.** `git commit -am "feat(COM-180): treat a table order like a paid one on the board"`

### Task 5: Kitchen screens

**Files:**
- Modify: `apps/web/src/components/kitchen/order-card.tsx`, `order-drawer.tsx`, `kitchen-board.tsx`
- Test: `apps/web/src/components/kitchen/kitchen-board.test.tsx`

**Interfaces:**
- Consumes: `columnOf`, `NEXT_STATUS`, `tableLabel`, `orderLabel`, `movedLabel` (Task 4).

- [x] **Step 1: Failing tests** in `kitchen-board.test.tsx`, with the file's own order fixture plus `status: "PLACED"`, `tableNumber: "7"`, `history: [{ status: "PLACED", by: "WAITER" }]` and no `basketId`:
  - the card is inside the region named "Novos" and shows the text "Mesa 7";
  - "Começar" calls `moveOrder` with that number and `"PREPARING"`;
  - opening it shows a dialog named "Mesa 7, pedido 43", the text "Lançado pelo garçom", and no "Cancelar pedido" button, while a kiosk order still has it;
  - a table order that arrives after the first render raises the new-order alert, the way the existing new-order test does for `PAID`.

- [x] **Step 2: Run.** `npm test -- kitchen-board` → the four fail.

- [x] **Step 3: Implement.**
  - `kitchen-board.tsx`: column lists and `newPaid` use `columnOf(o.status)`; `advance` reads `NEXT_STATUS[columnOf(order.status)]`; the "voltou para Prontos" toast uses `orderLabel(moved)`; the `footnote` is rendered only when `serves("cancel-order") && !opened.tableNumber`.
  - `order-card.tsx`: `column = columnOf(order.status)`; when `tableLabel(order)`, a strip under the band (full width, `bg-chip text-ink`, 28 px bold, 44 px tall); `aria-label` becomes `` `Abrir ${orderLabel(order).toLowerCase()}` `` ("Abrir mesa 7, pedido 43").
  - `order-drawer.tsx`: `column = columnOf(order.status)`; `aria-label={orderLabel(order)}`; the table as the first chip (`bg-ink text-on-dark`).

- [x] **Step 4: Run.** `npm test -- src/components/kitchen src/lib/kitchen` → pass. `npm run typecheck && npm run lint` → pass.

- [x] **Step 5: See it.** `npm run mock`, `npm run dev`, pair the browser as "Cozinha", then `npm run mock:orders -- 2` and `npm run mock:orders -- 2 --table 7`. Screenshot the board at 1280 and 1920 px wide with: a new table order, a late one (`POST /__mock/kitchen/backdate`, 12 min), a ready one, and the open drawer. Check: no overflow in the band, the strip reads from a step away, the kiosk cards did not change. Fix what is off, then send the screenshots to Kai.

- [x] **Step 6: Commit, and PR B once PR A has merged** (rebase as in Global Constraints). `CLAUDE.md`, Design section: one line on the "Mesa N" strip and `columnOf`. PR description lists what the cook sees.

---

## Phase 3 — back office (PR C, COM-181)

Branch: `git switch -c feat/COM-181-admin-tables feat/COM-179-contract-waiter-support`.

### Task 6: Table list rules

**Files:**
- Create: `apps/web/src/lib/admin/tables.ts` (no `server-only`: the editor imports it), `apps/web/src/lib/admin/tables.test.ts`

**Interfaces:**
- Produces:

```ts
export const MAX_RANGE = 200;
type Result = { tables: string[] } | { error: string };
export function sortTables(numbers: string[]): string[];                       // by Number, ascending
export function addTable(tables: string[], raw: string): Result;               // trims `raw`
export function addRange(tables: string[], from: string, to: string): Result;  // skips the ones already there
export function removeTable(tables: string[], number: string): string[];
export function readTables(form: FormData): TableList;                          // every "number" field, sorted
export function tableProblems(
  code: string,
  errors: { field: string; message: string }[] | undefined,
  sent: string[],
): { error: string; problems: string[] } | null;                                // null: not a tables problem
```

- [x] **Step 1: Failing tests.**

```ts
expect(sortTables(["10", "2", "1"])).toEqual(["1", "2", "10"]);
expect(addTable(["1", "2"], " 7 ")).toEqual({ tables: ["1", "2", "7"] });
expect(addTable(["1"], "1")).toEqual({ error: "A mesa 1 já está na lista." });
it.each(["0", "07", "7a", "", "10000", "-1", "1.5"])("refuses %j", (raw) =>
  expect(addTable([], raw)).toEqual({ error: "Use um número de 1 a 9999." }));
const range = addRange(["5", "12"], "1", "20");
expect("tables" in range && range.tables).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
expect(addRange([], "20", "1")).toEqual({ error: "O primeiro número não pode ser maior que o último." });
expect(addRange(["1"], "7", "7")).toEqual({ tables: ["1", "7"] });
expect(addRange([], "1", "9999")).toEqual({ error: "Adicione no máximo 200 mesas por vez." });
expect(addRange([], "1", "x")).toEqual({ error: "Use um número de 1 a 9999." });
expect(removeTable(["1", "2"], "2")).toEqual(["1"]);
// readTables: a FormData with number=10, number=2 → { tables: [{ number: "2" }, { number: "10" }] }
expect(tableProblems("TABLE_HAS_OPEN_CHECK", [{ field: "7", message: "open check" }], ["1"])).toEqual({
  error: "Nada foi salvo: há mesa com conta aberta.",
  problems: ["Mesa 7 tem conta aberta. Feche a conta no app do garçom antes de remover."],
});
expect(tableProblems("VALIDATION_FAILED", [{ field: "tables[1].number", message: "bad" }], ["1", "0"])).toEqual({
  error: "Nada foi salvo: há número de mesa inválido.",
  problems: ['"0" não é um número de mesa.'],
});
expect(tableProblems("VALIDATION_FAILED", undefined, ["1"])).toEqual({
  error: "Nada foi salvo: há número de mesa inválido.",
  problems: [],
});
expect(tableProblems("NOT_FOUND", undefined, [])).toBeNull();
```

- [x] **Step 2: Run.** `npm test -- src/lib/admin/tables` → fails (module not found).
- [x] **Step 3: Implement** the seven exports. The number rule is the contract's pattern, in one constant.
- [x] **Step 4: Run.** `npm test -- src/lib/admin/tables` → pass.
- [x] **Step 5: Commit.** `git add apps/web/src/lib/admin/tables* && git commit -m "feat(COM-181): add the table list rules"`

### Task 7: "Mesas" page

**Files:**
- Create: `apps/web/src/app/admin/(panel)/mesas/page.tsx`, `apps/web/src/components/admin/tables-editor.tsx`, `apps/web/src/components/admin/tables-editor.test.tsx`
- Modify: `apps/web/src/components/admin/nav.tsx`, `apps/web/src/app/admin/(panel)/layout.tsx`, `apps/web/src/components/admin/skeleton.tsx`, `apps/web/src/lib/core/served.ts`, `apps/web/src/lib/core/served.test.ts`

**Interfaces:**
- Consumes: Task 6's exports; `ActionForm`, `SubmitButton`, `attempt`, `load`, `asOwner`, `Streamed`, `PageHeader`, `Card`, `Field`, `inputClass`, `LoadError`.
- Produces:
  - `served.ts`: feature `"tables"` (`GET` and `PUT /v2/admin/tables`).
  - `TablesEditor({ tables, action }: { tables: string[]; action: (state: FormState, form: FormData) => Promise<FormState> })`, a client component.
  - `AdminNav({ hidden = [] }: { hidden?: readonly string[] })`: hrefs to leave out.
  - `TablesSkeleton()` in `skeleton.tsx`.

- [x] **Step 1: Failing tests.**
  - `served.test.ts`: `isServed("tables", { CORE_UNSERVED: "pace,tables" })` is `false`; unset is `true`.
  - `tables-editor.test.tsx` (set up as `form.test.tsx`):
    - renders one chip per table and one hidden `number` input each; with `tables={[]}` shows "Nenhuma mesa cadastrada.";
    - typing "21" and pressing "Adicionar mesa" (or Enter in the field) adds the chip and does not call `action`;
    - "De 1 até 5" then "Adicionar várias" adds the missing ones; a bad value shows the message from Task 6 in a `role="alert"` and changes nothing;
    - "Remover mesa 2" takes the chip out;
    - "Salvar" calls `action` with a FormData whose `number` values are the list on screen;
    - when `action` resolves `{ error, problems }`, the edited list is still on screen and the problems are listed (Review Focus 5).

- [x] **Step 2: Run.** `npm test -- tables-editor served` → fail.

- [x] **Step 3: Implement.**
  - `page.tsx`: `PageHeader` ("Mesas", the description of decision 7); `<Streamed fallback={<TablesSkeleton />}>` around an async loader that calls `await connection()`, answers `notFound()` when `!isServed("tables")`, loads `listTables` through `load(() => asOwner(...))`, and renders `<TablesEditor key={numbers.join(",")} tables={numbers} action={saveTables} />` (the `key` puts the saved list back after a save).
  - `saveTables` (inline `"use server"`, as in `aparelhos/page.tsx`): `attempt(async () => { … })`; inside, the `PUT` is in a `try`; an `AdminApiError` for which `tableProblems(error.code, error.errors, sent)` is not `null` is returned as that `{ error, problems }`; anything else is thrown again for `attempt`. On success: `revalidatePath("/admin/mesas")` and "Mesas salvas."
  - `tables-editor.tsx`: the list in `useState(tables)`; one `Card` with the chips (number, and a remove button with `aria-label="Remover mesa N"`, at least 36 px to tap), the count ("20 mesas"), and "alterações não salvas" when the list differs from `tables`; a second row with the single add and the range add (inputs `inputMode="numeric"`, no `name`, buttons `type="button"`); everything inside `<ActionForm action={action}>` with the hidden inputs and `<SubmitButton>Salvar</SubmitButton>`. Back office tokens only (`Fraunces` / `Manrope`, `Card`, `inputClass`); it must look finished at 375 px.
  - `nav.tsx`: icon `mesas` (`"M3 9h18M5 9v10M19 9v10M7 9V6h10v3"`), section `{ href: "/admin/mesas", label: "Mesas", icon: "mesas" }` in group "Loja" before "Aparelhos"; `hidden` filters sections.
  - `layout.tsx`: inside the existing `<Suspense>`, an async `Nav()` that awaits `connection()` and renders `<AdminNav hidden={isServed("tables") ? [] : ["/admin/mesas"]} />`.
  - `skeleton.tsx`: `TablesSkeleton` with the card's shape: the fixed labels as real text and a row of chip-sized `Bone`s.

- [x] **Step 4: Run.** `npm run typecheck && npm run lint && npm test` → pass.

- [x] **Step 5: See it.** `npm run mock`, `npm run dev`, owner login from the README. Walk: menu → "Mesas" → 20 chips; add 21; add 22 to 30; remove 30; "Salvar" → "Mesas salvas."; reload → the list stayed. Then `npm run mock:orders -- 1 --table 7`, remove 7, "Salvar" → the `409` message naming Mesa 7, the edited list still there. Then `CORE_UNSERVED=tables npm run dev` → no "Mesas" in the menu, `/admin/mesas` is the 404. Screenshots at 375 / 768 / 1024 / 1440 px (empty, 20 tables, the `409`); check the chip row wraps, nothing clips, and every other page's menu is intact. Send them to Kai.

- [x] **Step 6: itodev, docs, PR C.**
  - itodev (`comanda/itodev/web`): read `CORE_UNSERVED` and add `tables` to it (keep the names already there). Kai's standing yes covers itodev.
  - `CLAUDE.md`: `tables` in the `CORE_UNSERVED` list of "Working agreements"; one line on the Mesas page (`src/lib/admin/tables.ts`, whole-list save, the `409` keeps the edited list). `README.md` if a command changed.
  - Commit `feat(COM-181): add the tables page to the back office`; PR C once PR A has merged (rebase as in Global Constraints).

---

## Phase 4 — real Core API (blocked on Bruno)

### Task 8: Run on itodev against Bruno's cut

- [ ] **Step 1:** When Bruno says his waiter cut is on `comanda/itodev/core-api`, take `tables` out of `CORE_UNSERVED` on `comanda/itodev/web` and redeploy the current rc.
- [ ] **Step 2:** Owner login → "Mesas": 1 to 20 from his seed; add 21, save, reload; remove 21, save.
- [ ] **Step 3:** With Luiz's app or a `curl` to `POST /v2/waiter/tables/7/orders` (staff `garcom`): the order shows on the kitchen board in "Novos" with "Mesa 7", moves to "Pronto" and "Retirado", its history says "Lançado pelo garçom".
- [ ] **Step 4:** Remove table 7 while its check is open → the `409` message names Mesa 7.
- [ ] **Step 5:** Report to Kai what passed, with the itodev URL, the login per role and what to click. Update `CLAUDE.md` ("Core API" paragraph: what it serves now) in a small PR.

## Not in this plan

- "Mesa N" in the "Retirados" list and in the new-orders bar (the spec names only the card, the drawer and the two messages). Ask Kai; if yes, it is one line each in Task 5.
- Prod: it runs on the mock, which serves the tables, so "Mesas" appears there with the next release unless prod gets `CORE_UNSERVED=tables`. Kai decides on release day.
- Checks, payment methods and staff in the back office (spec non-goals).
