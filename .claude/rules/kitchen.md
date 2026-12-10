---
paths:
  - 'apps/web/src/app/kitchen/**'
  - 'apps/web/src/components/kitchen/**'
  - 'apps/web/src/lib/kitchen/**'
  - 'apps/web/src/app/globals.css'
---

# Kitchen screen: large-type look and table orders

The kitchen has a large-type, dark look for older cooks reading from a step away (COM-178, Kai,
28 Nov 2026): canvas row KG1–KG5 ("Cozinha com letra grande", option C), which replaces K1–K5 as
the kitchen's visual reference. Its tokens are overridden on `.kitchen-stage` in
`src/app/globals.css` (wrapper in `src/app/kitchen/layout.tsx`). `ground` is the dark page, and
text on it is `on-dark` / `on-dark-muted`; inside a white surface a light fill is `chip`, never
`ground`. Each order card says its state in colour and in words: a band and border in yellow (new),
white (on time, a dark clock chip from 5 min), red (late, "Atrasado, 12 min") or green (ready).
Item names are 30 px and main buttons at least 66 px tall; the header must fit 1280 px, so its
rare actions are icon buttons ("Encerrar o dia") and the "Cozinha" title is for screen readers only.
A table order (`PLACED`, COM-180) sits in Novos with the paid ones: a status reaches a column only
through `columnOf()` (`src/lib/kitchen/board.ts`), never by comparing to `"PAID"`, and an unknown status
leaves the board. Its card has a "Mesa 7" strip under the band (`bg-chip`, 28 px), its drawer a "Mesa 7"
chip, its history "Lançado pelo garçom", and it has no "Cancelar pedido".
"Indisponível" on an order line (instead of "Acabou") comes from the active menu: `listUnavailable()`
(`src/lib/kitchen/core.ts`) reads `GET /v2/menus/active` with the kitchen's token when the board opens
and with every slow reload (60 s live, 10 s polling), and `mergeUnavailable()` keeps a mark this tablet
made after a read left (COM-100). There is no kitchen-only read in the contract.
A take-out order (`orderType: TAKE_OUT`, contract 2.3.0) has a "PARA LEVAR" strip under the band
(`takeOutLabel()` in `src/lib/kitchen/order.ts`; `bg-ink text-on-dark`, the strongest contrast) and a
"PARA LEVAR" chip in its drawer header. Dine-in cards have neither.
