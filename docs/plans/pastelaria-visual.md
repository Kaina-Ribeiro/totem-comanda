# Kiosk look for A Casa do Pastel — plan (COM-176)

**Goal:** the kiosk in the "B, amarelo" look with larger text, and the mock showing the pastelaria's menu.
**Spec:** `docs/pastelaria/SPEC.md` (read it first; this plan only orders the work).
**Branch:** `feat/COM-176-pastelaria-kiosk-look`, PR into `release/v0.8` (to be cut; needs Kai's yes).
**How:** colour and font tokens overridden on `.kiosk-stage` in `src/app/globals.css`; kiosk fonts
loaded in `src/app/kiosk/layout.tsx`; a pass over `src/components/kiosk/**` for hand-written
colours, `on-accent` over dark, accent used as text, and text sizes.

## Rules for every task

- Kiosk only: `src/components/admin`, `src/components/kitchen` and their pages do not change.
- No contract change, no new production dependency (`next/font` is already there).
- On yellow the text is dark. Over a photo or a dark area the text is `on-dark`.
- Checks in `apps/web`: `npm run typecheck && npm run lint && npm test`.

## Tasks

| # | Task | Done when | Status |
|:--|:--|:--|:--|
| 1 | Mock menu: `mock/v2/seed-casa-do-pastel.ts` + photos in `mock/media/casa-do-pastel`; default demo menu; Abigail behind `MOCK_MENU=abigail`; store name "A Casa do Pastel"; badge colours | `seed-casa-do-pastel.test.ts` passes (validator, order, a file for every image); `/kiosk` shows pastéis | done |
| 2 | Theme: tokens on `.kiosk-stage` (ground `#f4f4f4`, accent `#ffc20e`, on-accent `#1f1f1f`, detail `#d52b1e`), new `on-dark` token, Baloo 2 + Nunito in the kiosk layout | menu, item, basket and sheets in B; admin and kitchen screenshots unchanged | todo |
| 3 | Dark areas and accent-as-text: opening, paused, unavailable, success, dialogs' backdrops, idle ring; no italics | opening screen and order number readable (screenshots) | done for opening, success, idle ring; paused, unavailable, closed, card, coupon and cancel not seen yet |
| 4 | Text size: every `text-[Npx]` under 40 px in `src/components/kiosk` grows about 15% | no clipped or overflowing text on any screen at 1080x1920 | done on opening, menu, item, swap, cross-sell, basket, pay, Pix, success; the rest not seen yet |
| 5 | Docs: `CLAUDE.md` (first client, Stack fonts, Design, mock commands), `docs/prototype/README.md`, `README.md` if a command changed | the three files say what the code does | done |

## Watch for (no test covers these)

- A long item name (two or three lines) in the grid, the basket and the swap sheet after the size bump.
- An item with no photo (letter placeholder) on the new grey ground.
- English: longer strings in the same boxes.
- The Pix QR code and the card instructions on white.
- The closed screen and the "Temporariamente offline" overlay, which are outside the journey.

## Not in this plan

Owner customisation, banners, a contract change, the opening screen's photo and phrases (waiting
for the pastelaria's own), the real prices.
