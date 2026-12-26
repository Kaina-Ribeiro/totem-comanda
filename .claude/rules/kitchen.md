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
A counter order (`PAID` by `WAITER`, placed by the cashier: no `tableNumber` and no `basketId`, see
`isCounterOrder()`) shows "Balcão" in the same strip and chip, and "Pago no balcão" in its history.
"Indisponível" on an order line (instead of "Acabou") comes from the active menu: `listUnavailable()`
(`src/lib/kitchen/core.ts`) reads `GET /v2/menus/active` with the kitchen's token when the board opens
and with every slow reload (60 s live, 10 s polling), and `mergeUnavailable()` keeps a mark this tablet
made after a read left (COM-100). There is no kitchen-only read in the contract.
A take-out order (`orderType: TAKE_OUT`, contract 2.3.0) has a "PARA LEVAR" strip under the band
(`takeOutLabel()` in `src/lib/kitchen/order.ts`; `bg-ink text-on-dark`, the strongest contrast) and a
"PARA LEVAR" chip in its drawer header. Dine-in cards have neither.
Under each line's name (COM-208, contract 2.4.0, design `docs/specs/2026-12-10-com-sem-modifiers-totem-design.md`
5.4): the choices, "Com:" with the extras (`INGM`), "Sem:" with `removed` in the red of "Obs.:", then
"Obs.:". One component, `LineDetail` (`src/components/kitchen/line-detail.tsx`), draws it on the card,
the drawer and Retirados (no note there); Produção uses `lineSummary()`. `kitchenLines()` reads a line
this way only when some line at any depth has `modifierType` or a non-empty `removed`
(`hasOptionKinds`); an order priced before 2.4.0 keeps every option in one list, as before. Kept
ingredients are hidden but stay in `choices` ("Acabou") and in the merge key. No gate: the kitchen
follows the fields whatever `CORE_UNSERVED` says. No prices on the kitchen.
Order cards are `relative` (COM-211): a card's `sr-only` text is `position: absolute`, and without a
positioned ancestor it escaped the column's scroll box and let the whole page scroll to an empty
screen. The card's band (`min-h-[68px]`) wraps "Atrasado, 12 min" in a narrow column instead of
cutting it at the edge, never inside "12 min". The header fits 1280 px, not 1024 (backlog).
