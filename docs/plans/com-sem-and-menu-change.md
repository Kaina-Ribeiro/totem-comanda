# "Com:"/"Sem:" and the menu change mid-order

Two designs Bruno asked for on 10 Dec 2026 (Kai forwarded them the same day). They touch the same
kiosk files (`basket.ts`, `basket-screen.tsx`, `strings.ts`), so they ship one after the other.

- A: `docs/specs/2026-12-10-com-sem-modifiers-totem-design.md` (totem part of contract 2.4.0).
  Companions: the Core API's `api/specs/2026-12-10-com-sem-modifiers-api-design.md` and the waiter
  app's `comanda_app/docs/specs/2026-12-10-com-sem-modifiers-waiter-design.md`.
- B: `docs/specs/2026-12-10-kiosk-menu-change-mid-order-design.md`.

A goes first: the Core API and waiter app rollout (A's section 3.4) waits for the totem release.

## Status

| Phase | Task | Status |
|:--|:--|:--|
| A · Com/Sem (COM-208) | 0. `option-kinds` added to `CORE_UNSERVED` of `comanda/itodev/web` (3.4 step 0) | ✅ done 10 Dec 2026 (`pace,force-menu,close-day,cancel-order,tables,option-kinds`) |
| A | 1. Kiosk basket: choices, "Com:" with prices, "Sem:"; the "sem X" note behind `option-kinds` | ✅ built |
| A | 2. Mock: `modifierType` and `removed` on every `CheckItem`; Casa do Pastel extras `INGM` | ✅ built |
| A | 3. Kitchen: choices, "Com:", "Sem:" on card, drawer, collected and production views; older orders as before | ✅ built |
| A | 4. Rules (`kiosk.md`, `kitchen.md`, `core-unserved.md`, `CLAUDE.md`), tests, screens, PR | ✅ merged 10 Dec 2026 (PR 156) |
| A | 5. After merge: reload every kitchen screen (3.4 step 1); itodev menu `MODI` → `INGM` (section 6) | ✅ menu switched by Bruno on itodev, who also approved section 10's calls (10 Dec 2026); the shop reloads its kitchen screens and kiosk before opening after the prod deploy |
| A | 6. Totem release in prod (3.4 step 1) | ✅ `v0.11.9`, 10 Dec 2026, 14:46 BRT (PR 158) |
| B · menu change (COM-209) | 1. `loadActiveMenu` returns the ETag; `beginJourney`/`switchLanguage` return `menuEtag`; `refreshMenu` | ✅ built |
| B | 2. Fitting a line (pure, section 5.4) with the 10 Dec cases as tests | ✅ built (`lib/kiosk/menu-change.ts`) |
| B | 3. Journey: `menuRefreshed`, the same fitting on `relocalized`, check on opening "Seu pedido", one refresh on `VALIDATION_FAILED` | ✅ built (action `menuChecked`; the pill fits too, without prices) |
| B | 4. "Seu pedido": message, "Mudou" and "Escolha: {grupo}" tags, pay waits for the check | ✅ built (a tap waits, 3 s cap) |
| B | 5. `kiosk.md` rule changed (second server call), tests, screens, PR | ✅ merged 10 Dec 2026 (PR 157), in prod with `v0.11.9` |

## Notes for B

- The BFF caches the menu per `deviceId:language:orderType` (take-out, 2.3.0), not per
  `deviceId:language` as the design says: `refreshMenu` takes the journey's `orderType` too.
- The design's section 7 leaves to the builder: names, where the fitting lives, the look of the
  tags, how pay waits for the check, and whether lines that become identical merge.

## Steps outside this repository (not ours)

- A 3.4 step 2: the waiter app build that sends kept ingredients (Luiz).
- A 3.4 step 3: the Core API with 2.4.0 on itodev (Bruno), only after the totem release and step 2.
- A 3.4 step 4: take `option-kinds` out of itodev's `CORE_UNSERVED` and redeploy the web app, after step 3.
