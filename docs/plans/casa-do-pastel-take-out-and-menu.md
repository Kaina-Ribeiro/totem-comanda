# Plan: take-out orders and menu changes for A Casa do Pastel

Spec: `docs/specs/2026-12-09-casa-do-pastel-totem-comanda-design.md` (Bruno, 9 Dec 2026; Kai asked to
build it the same day). The Core API side is Bruno's (`2026-12-09-casa-do-pastel-api-design.md`, in
the Core API repository). Release line: `release/v0.10`.

The itodev menu data is not changed here: Bruno is settling it with the shop (9 Dec 2026). Section 6
of the spec (juice packaging and take-out prices on itodev) waits for the Core API with 2.3.0.

## Phases

| Phase | Ticket | Branch | Spec sections | Depends on | Status |
|:--|:--|:--|:--|:--|:--|
| 1. Menu look and subcategory navigation | COM-202 | `feat/COM-202-kiosk-menu-subcategories` | 5.3, 5.4, 5.5, 5.6 | none | in progress |
| 2. Contract 2.3.0, mock, BFF, kitchen, back office | COM-203 | `feat/COM-203-contract-take-out` | 5.1, 5.2 (gate, BFF, menu reading, kitchen, back office, mock, docs) | none; merge needs Kai's yes (contract) | in progress |
| 3. Take-out on the kiosk journey | COM-204 | `feat/COM-204-kiosk-take-out` | 5.2 (journey state, choice screen, pill, strings) | phases 1 and 2 merged | waiting |

Phases 1 and 2 touch different files and run in parallel. Phase 3 changes `journey-state.ts`,
`menu-screen.tsx` and `basket-screen.tsx` on top of both.

## After the code

1. On itodev, add `take-out` to the web app's `CORE_UNSERVED` before deploying phase 3, until the
   Core API with contract 2.3.0 is deployed there.
2. Once it is: take `take-out` off the list and do section 6 of the spec (Bruno's call, menu data).
