# Plan: take-out orders and menu changes for A Casa do Pastel

Spec: `docs/specs/2026-12-09-casa-do-pastel-totem-comanda-design.md` (Bruno, 9 Dec 2026; Kai asked to
build it the same day). The Core API side is Bruno's (`2026-12-09-casa-do-pastel-api-design.md`, in
the Core API repository). Release line: `release/v0.10`.

The itodev menu data is not changed here: Bruno is settling it with the shop (9 Dec 2026). Section 6
of the spec (juice packaging and take-out prices on itodev) waits for the Core API with 2.3.0.

## Phases

| Phase | Ticket | Branch | Spec sections | Depends on | Status |
|:--|:--|:--|:--|:--|:--|
| 1. Menu look and subcategory navigation | COM-202 | `feat/COM-202-kiosk-menu-subcategories` | 5.3, 5.4, 5.5, 5.6 | none | merged (#134) |
| 2. Contract 2.3.0, mock, BFF, kitchen, back office | COM-203 | `feat/COM-203-contract-take-out` | 5.1, 5.2 (gate, BFF, menu reading, kitchen, back office, mock, docs) | none; merge needs Kai's yes (contract) | merged (#136) |
| 3. Take-out on the kiosk journey | COM-204 | `feat/COM-204-kiosk-take-out` | 5.2 (journey state, choice screen, pill, strings) | phases 1 and 2 merged | merged (#138) |

Phase 3's choice screen follows prototype `02-OrderType`'s layout in the shop's look, with the spec's
labels ("Comer aqui" / "Para levar") and no card subtitles; Kai approved it from screenshots on
9 Dec 2026.

Phases 1 and 2 touch different files and run in parallel. Phase 3 changes `journey-state.ts`,
`menu-screen.tsx` and `basket-screen.tsx` on top of both.

## After the code

1. On itodev, `take-out` is in the web app's `CORE_UNSERVED` (done on 9 Dec 2026, before phase 2
   merged, because phase 2 already reads the gate in the report and the item form). It stays
   there until the Core API with contract 2.3.0 is deployed on itodev.
2. Once it is: take `take-out` off the list and do section 6 of the spec (Bruno's call, menu data).
