---
paths:
  - 'docs/plans/**'
  - 'docs/pilot-v2/**'
  - 'docs/plan.md'
  - 'infra/**'
  - 'contract/**'
  - 'apps/web/mock/v2/payments.ts'
---

# Roadmap

## Phases

| Phase | Goal | Done when |
|:--|:--|:--|
| 0 | Foundation: Next.js app, BFF, device auth, config, heartbeat, PWA shell, HTTPS deploy | The kiosk, in a regular browser over the server's HTTPS address, reaches the Core API |
| 1 | Back office and menus: catalogue, schedules, sold out, discounts | The menu switches by itself |
| 2 | Kiosk ordering: full flow, PT/EN, coupons, simulated payment, number on screen | A real order on the unit |
| 3 | Kitchen screen (SSE) and daily report | Order in the kitchen in 2 s |
| 4 | Kiosk board (Orange Pi, Chromium kiosk, measurements), payment terminal, receipt and kitchen printers, NFC-e | Real sale, valid NFC-e, on a locked kiosk |
| 5 | Pilot at the bakery | Owner keeps it running |

Everything that is hardware is phase 4, last: the kiosk board itself, the payment terminal and the
printers (Kai, 30 Oct 2026; this overrides `docs/plan.md`, which had the board in phase 0). Until
then the kiosk is developed and tested in a regular desktop browser at 1080x1920; the board setup
kit waits in `infra/kiosk/`.
Payment in the pilot is Mercado Pago Pix + Point through the Core API (`POST /v2/payments`); the mock
simulates Mercado Pago (`POST /v2/payments/{id}/simulate` and `/__mock/payments/{id}`).

The `x-phase` field on each contract operation is **not** a phase of this table: it is the phase of
the pilot plan (`docs/plans/pilot-v2.md`) that moved the app onto that operation (2 kiosk, 3 menu
editor, 4 kitchen, store, devices, orders, report; 6 waiter app support, the guest paper on the
board's printer, and the print environments with their order tickets). The Core API needs all 74.
