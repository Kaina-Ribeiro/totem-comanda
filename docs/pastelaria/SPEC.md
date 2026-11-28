# Kiosk look for A Casa do Pastel (COM-176)

Status: **in progress** (28 Nov 2026). Kai picked B, then asked for larger text, a readable
opening screen and the pastelaria's items in the mock. Plan: `docs/plans/pastelaria-visual.md`.

## Why

The first client is no longer the bakery: it is A Casa do Pastel, a simple pastelaria in the
Mercado Municipal of Campos do Jordão, run by Bruno's mother. Kai and Bruno (28 Nov 2026) find the
current kiosk look too refined for its guests: a serif display font, cream and brown, small text.
They want "meio McDonald's": plain, direct, slightly larger letters, without making it ugly.

## Decided by Kai and Bruno

- Change only **fonts, colours and text size**. The layout of the 12 approved screens stays.
- Direction **B, "amarelo"**, picked from three options shown on the real menu screen:
  white ground, yellow buttons with dark text, red for details, rounded sans-serif type.
- Owner customisation (opening photo, banners, texts) is **later**, not in this work.
- The mock's demo menu becomes A Casa do Pastel's, with photos from its Instagram.

## Goals

- Every kiosk screen in the B palette and fonts.
- Text a guest has to read is larger than today.
- The back office and the kitchen screen look exactly as they do today.

## Not in this work

- Owner customisation, banners, any contract change (nothing for the Core API here).
- A theme per store. One kiosk look; the bakery look is replaced. (Claude's assumption, stated to
  Kai twice without objection. If both stores will run, this becomes a per-store theme.)
- Layout changes: positions, grid, flows and components stay as in `docs/prototype`.

## Must not happen

- White or light text on yellow (unreadable). On yellow the text is always dark.
- Text clipped or overflowing because it grew.
- The back office or kitchen changing colour or font.

## Approaches

1. **Kiosk-only theme (picked).** The colour and font tokens of `globals.css` are overridden on
   the kiosk stage (`.kiosk-stage`, `src/app/kiosk/layout.tsx`); a pass over each kiosk screen
   raises text sizes and fixes the places where a colour is written by hand. Admin and kitchen
   read the same tokens (about 10 files each) and are not touched.
2. Change the tokens globally. Less code, but repaints the back office and the kitchen, which
   nobody asked for.
3. Theme per store, served by the Core API. Needs a contract change and Bruno's work; it belongs
   with owner customisation, later.

## Design

**Colours** (kiosk only; values from the preview Kai and Bruno picked from):

| Token | Today | New |
|:--|:--|:--|
| ground | `#f3efe8` cream | `#f4f4f4` light grey (white hid every white button and card) |
| ink | `#2b211c` | `#1f1f1f` |
| accent (buttons, order bar) | `#4e3426` brown | `#ffc20e` yellow |
| on-accent (text on accent) | `#faf6f0` light | `#1f1f1f` dark |
| detail (badges, highlights) | `#b07a3a` | `#d52b1e` red |
| price | `#6b4430` | `#1f1f1f` |
| leaf (success) | `#4f6b45` | `#1f8a3b` |
| tabs, tray, hover, image-bg | warm greys | neutral light greys |

**Fonts** (kiosk only, through `next/font`, no new dependency): **Baloo 2** for titles
(`--font-display`), **Nunito** for text (`--font-sans`). Fraunces and Manrope stay for the back
office and kitchen. The italic brand name in the header becomes upright.

**Text size** (Claude's proposal, "um pouco maiores" was the only instruction): on the 1080x1920
screen nothing a guest reads is under 30 px (today the smallest is 25.5 px); item names and prices
go from 30 / 28.5 px to about 34 px; category names from 27 to about 31 px. In practice: every
kiosk text under 40 px grows about 15%; titles stay. Checked screen by screen, on screenshots.

**Proposed extra, colour only** (Claude's suggestion, Kai can cut it): the "+" button on a menu
card filled yellow instead of a thin outline, and the selected category marked more strongly.

**Found when B was applied to eight real screens** (28 Nov 2026), now part of the design:

- Yellow is a fill only. Text or numbers that used the accent colour (the order number) are dark.
- Text over a photo or a dark area (opening, paused, unavailable, the "back to start" bar) keeps a
  fixed light colour, through a new `on-dark` token, instead of `on-accent`.
- The opening screen's button is yellow with dark text.
- No italics: Baloo 2 has none, the browser would fake it.
- The "Novidade" badge colours come from the mock's badge data, not the theme: the seed changes.

**Mock menu.** `mock/v2/seed-casa-do-pastel.ts`, photos in `mock/media/casa-do-pastel`, cropped
from two screenshots of the Instagram grid Kai pasted (low resolution; originals wanted). Names
come from her flyers where they could be read; **every price and some flavours are invented**
until the printed menu arrives. Abigail Coffee's menu stays, behind `MOCK_MENU=abigail`.

**Known risk.** `on-accent` turns from light to dark. It is used 37 times in 14 kiosk files, and
some of those are text over a dark photo or the dark "night" background (opening, paused and
unavailable screens), where dark text would vanish. Each use is checked; those get an explicit
light colour.

## Open, needs Kai or Bruno

- **Opening screen photo.** `public/kiosk/hero.jpg` is still the bakery's (bread on a counter)
  and is fixed in the code. It needs one good, large photo from the pastelaria; the Instagram
  crops are too small for a 1080x1920 background.

The opening screen's phrases changed on 28 Nov 2026 (Kai: "tira esse fornada fresca, agora é
pastel"): the title is the pastelaria's own Instagram line, "O melhor pastel da cidade."; the
tagline ("Pastéis, lanches e salgados") uses the words of its flyers; the body ("Escolha aqui e
retire no balcão, sem fila.") is Claude's wording, for Kai to correct.

## Done when

- Screenshots of every kiosk screen at 1080x1920, before and after, with no clipped or overflowing
  text: opening, menu, item, basket, coupon, cross-sell and swap sheets, checkout (Pix and card),
  success, cancel dialog, idle dialog, paused, unavailable, closed.
- Back office and kitchen screenshots unchanged.
- `npm run typecheck && npm run lint && npm test` pass in `apps/web`.
- `CLAUDE.md` (Stack, Design) and `docs/prototype/README.md` say that the kiosk's colours, fonts
  and sizes now come from this spec.

## Left to the builder

Exact grey values, exact sizes per element, font weights, and how the kiosk fonts are loaded so
the back office does not download them.
