# Kiosk: the menu changes while a guest is ordering

Date: 2026-12-10. Status: queued after the "Com:"/"Sem:" work (Bruno asked for it; Kai, 10 Dec 2026). Repository: `totem-comanda` (`apps/web`) only.
Related design, in the other repository: `api/specs/2026-12-10-basket-rejected-reason-log-design.md`
(the Core API logs why it refused a basket). The two ship independently.

## 1. Intent

On 10 Dec 2026, at 13:21 UTC, the menu of A Casa do Pastel changed on itodev: the Bauru's removable
"Queijo" (`ing-queijo`) became "Mussarela" (`ing-mussarela`), among 146 other changes. A guest had
started an order at 13:16. At 13:24 they added a Bauru ("Ovo", "Sem: Presunto") and "Seu pedido"
showed "Não deu para calcular o total. Tente de novo." The total stayed "—" and "Escolher como
pagar" stayed off. "Tentar de novo" sent the same lines again and failed again. The only way out was
to cancel the whole order.

Root cause: the kiosk loads the menu once per journey (`beginJourney` → `loadActiveMenu`), and the
basket lines carry the option ids of that menu (`toOrderItems`). The Bauru line went out with
`ing-queijo`; the Core API answered 422 `VALIDATION_FAILED`, "ing-queijo is not an option of
cp-lanches-bauru". The Core API and the new menu were right; the kiosk was still on the old menu.

What the owner wants (Bruno, 10 Dec 2026): the order goes on. The kiosk picks up the new menu,
fits the guest's lines to it, and tells the guest that something changed, so they can check. It
never changes an item silently.

## 2. Goals, non-goals, anti-goals

Goals:

1. The kiosk notices a menu change during the journey and moves the journey to the new menu,
   without losing the basket.
2. Each basket line is fitted to the new menu, keeping what the guest chose (see section 5).
3. If any line came out different, "Seu pedido" shows the message
   **"Um de seus itens mudou, confira a descrição!"** and those lines get a **"Mudou"** tag.
4. If a line now needs a required choice the kiosk cannot make for the guest (a new required group
   with no default, like "Gelo" on the caldo de cana or "Açúcar" on the juices), the line is marked
   **"Escolha: {grupo}"** and "Escolher como pagar" stays off until the guest fixes it through
   "Editar".
5. The failure of 10 Dec cannot happen again: a basket the Core refuses with `VALIDATION_FAILED`
   because of a menu change recovers by itself.

Non-goals:

- Silent changes of any kind. The owner rejected "fit the lines and say nothing" on 10 Dec 2026.
- Following a product whose own id changed. Example from 10 Dec: the 300 ml caldo de cana went from
  product `cp-caldo-de-cana-300ml` to a size of the new product `cp-caldo-de-cana`. Such a line is
  "gone" and keeps today's "Item indisponível / Saiu do cardápio. Remova para continuar."
- Telling the guest what exactly changed ("Queijo virou Mussarela"). The message is generic by
  decision; the guest checks the item through "Editar".
- Changes in the contract, the mock, the Core API, the kitchen board or the back office.
- Pushing menu changes to the kiosk (stream or polling while idle).

Anti-goals (a failure even if it works):

- An item that changes what the guest gets or pays with no message and no tag.
- The kiosk guessing a match between two different ids by name or position ("Queijo" → "Mussarela").
  Only the same option id counts as the same option.
- The guest charged an amount they did not see. The total keeps coming from `POST /v2/totals`, and
  the payment's existing "O valor mudou" screen (`BASKET_CHANGED`) stays as the last guard.
- The guest blocked because the menu check failed (network, Core down). A failed check changes
  nothing; today's behaviour stays.
- A Core call per tap, or a visible delay when "Seu pedido" opens on the ARM board.

## 3. Constraints

- **This changes a kiosk rule.** `.claude/rules/kiosk.md` (from spec OP-START-04) says: load the
  menu once at journey start; the only server call is `POST /v2/totals`, which never blocks a tap.
  This design adds a second call, the menu check when "Seu pedido" opens (section 5.2). It never
  blocks a tap either, and normally costs a `304`. The rule's text is updated with this work.
- The kiosk never computes an amount it charges (pilot SPEC 4.2, as changed on 9 Dec 2026: display
  sums only). Every price on "Seu pedido" comes from the Core.
- The browser never holds the device token; every Core call is a Server Action (`app/kiosk/actions.ts`).
- `GET /v2/menus/active` answers with a strong ETag: SHA-256 of the menu JSON
  (`api/.../shared/ETags.java`). Any change to the menu, in that language, changes the ETag, and an
  unchanged menu answers `304` to `If-None-Match`. The BFF already keeps one copy per
  `deviceId:language` (`EtagCache` in `lib/kiosk/core.ts`).
- Strings exist in pt-BR and en (`lib/kiosk/strings.ts`) and the owner's language pack can override
  them.
- The kitchen note ("sem Presunto") is built from the menu the journey holds (`kitchenNote` in
  `basket.ts`), so it follows the new menu by itself.

## 4. Approaches

Considered:

- **A. Check on "Seu pedido", ask the Core whether the menu changed (chosen).** Every time "Seu
  pedido" opens, and when a totals call fails with `VALIDATION_FAILED`, a Server Action asks the Core
  for the active menu with the journey's ETag. Unchanged: `304`, and nothing travels to the browser.
  Changed: the new menu comes back and the lines are fitted. Catches every kind of change (ids,
  required groups, prices) before the guest pays, at the cost of one cheap request per visit to
  "Seu pedido".
- **B. React only to the Core's refusal.** Reload the menu only when `POST /v2/totals` answers
  `VALIDATION_FAILED`. Fewer requests, but it misses changes the Core accepts: a new default
  ingredient (the line would go out without it, and the kitchen would leave it out with no note),
  or a price change. The owner wants every change shown, so B alone does not fit.
- **C. Push.** The Core tells the kiosks when the menu changes (stream). Catches changes even on the
  menu screen, but needs Core and contract work and a long-lived connection on the board, for a rare
  event. Not worth it now.

Chosen: A, with B's trigger kept as a second entry point. Pick made by Claude (Bruno handed over the
how); Bruno can change it at approval.

## 5. Design

### 5.1 Knowing which menu the journey holds

- `loadActiveMenu` also returns the menu's ETag (from the Core answer, or the stored one on `304`).
- `beginJourney` and `switchLanguage` return it as `menuEtag`; the journey state keeps it next to
  `menu`.
- New Server Action `refreshMenu({ language, etag })`:
  - runs only for a KIOSK device, like the others;
  - calls `loadActiveMenu(language)` (the BFF sends its own `If-None-Match`);
  - if the resulting ETag equals `etag`, answers `{ changed: false }` with no menu;
  - otherwise answers `{ changed: true, menu, kitchenNames, etag }` and logs one line on the server
    (`Menu changed mid-journey`, device id, language, the first 8 characters of the old and new
    ETag);
  - on any failure answers a failure; the journey ignores it (anti-goal: never block the guest).
  - `NO_ACTIVE_MENU` (the store closed meanwhile) is also ignored here; the existing payment checks
    handle a closed store.

### 5.2 When the kiosk checks

- Each time "Seu pedido" opens: from the menu, back from the item screen, back from checkout (the
  checkout's `basket` step already sends the guest there when the Core refuses the basket).
- While "Seu pedido" is open and `POST /v2/totals` answers `VALIDATION_FAILED`: refresh once. If the
  menu changed, fit the lines and price again. If it did not change, show today's error (no loop).
- Not on the menu screen or the item screen (Claude's call, after review). The basket is also priced
  there today (`PRICED_PHASES`: menu, item, basket), and a `VALIDATION_FAILED` there keeps today's
  behaviour: no total in the menu bar until the guest opens "Seu pedido". Swapping the menu while
  the guest browses could pull the open product from under the item screen, or save a draft with
  old group keys. A line added from an old menu is fitted the moment "Seu pedido" opens.
- On open, "Seu pedido" shows the total it already has, and the check runs alongside (Claude's call,
  after review). Holding every open behind "Atualizando…" for the rare change would slow the normal
  case on the ARM board. While the check runs, "Escolher como pagar" waits; it is a `304` in the
  normal case, so the wait is not visible. If the menu changed, the lines are fitted and priced
  again, and the total moves together with the message that explains it.
- The payment keeps its own guards: `BASKET_CHANGED` ("O valor mudou") and `VALIDATION_FAILED`
  (back to "Seu pedido", which checks again).

### 5.3 Moving the journey to a new menu

One reducer action (e.g. `menuRefreshed`) replaces `menu` and `menuEtag` and fits every line. The
same fitting runs on `relocalized` (language change), so any replacement of the menu goes through
one path. A language change alone does not change option ids, so it yields no tags.

### 5.4 Fitting a line (pure function, `lib/kiosk/`)

Input: the line, its product in the old menu, its product in the new menu. Output: the new line and
a status: `same`, `changed`, `needsChoice` (with the group's name) or `gone`.

1. **Product missing** from the new menu (`menu.products`): `gone`. The line stays as it is and
   "Seu pedido" shows today's "Item indisponível" row. A product still on the menu but switched off
   (`available: false`) is not touched either: the Core answers `ITEM_UNAVAILABLE` and the guest
   gets today's named message ("{name} acabou de esgotar. Remova para continuar.").
   **Available** in the rules below means listed in the group with `available: true`. A picked
   option that is switched off (the kitchen's "Acabou", the back office's "Disponibilidade", which
   also change the menu's ETag) is treated like a deleted one (Claude's call, after review). That is
   how `initialDraft` already builds new lines, and the guest is told through the "Mudou" tag
   instead of being stopped. A required size that ran out becomes `needsChoice`.
2. **Ingredient groups (`INGR`)**: what the guest decided is what they took out. Taken out = options
   with `defaultQuantity > 0` in the old product's `INGR` groups that the line did not pick. In the
   new product, each `INGR` group gets its defaults (available, `defaultQuantity > 0`) except the
   options taken out, by id.
   Bauru on 10 Dec: taken out = {`ing-presunto`}; new picks = `ing-mussarela`, `ing-tomate`,
   `ing-oregano`. A taken-out ingredient that no longer exists has nothing to remove.
3. **Other groups** (`MODI`, `SIZE`, combo): each picked option is kept when the same option id is
   available in the group with the same key in the new product. If that group key is gone, the
   option is kept when its id is available in exactly one non-`INGR` group at the same level of the
   new product. Example: the "Ovo" on the Pão na chapa moved from `grp-adicionais-ovo` to
   `grp-adicionais-pao-na-chapa` on 10 Dec and is kept. Quantities are cut to the option's
   `maxChoices` and the group's `max`, in the order of the line's picks. Anything else is dropped.
4. **Nested groups** under a kept option follow the same rules; a nested group that is new gets its
   defaults.
5. **Status**:
   - `needsChoice` when the fitted line does not satisfy the new product (`canAdd` on
     `lineToDraft`); the name is the first unsatisfied group's name.
   - `changed` when the set of (option id, quantity) differs from the old line's. A pick that only
     moved to another group with the same id and quantity is not a change.
   - `same` otherwise.
   - A text-only change (name, description, photo) is not a change.
6. **Price** (Claude's call, after review): a line is also `changed` when the menu price of its
   product (`price`, the dine-in price `readMenu` already resolves) or of any option it keeps differs
   between the old and the new menu. This is an equality check, not a sum: the kiosk still computes
   no amount, and every amount shown still comes from `POST /v2/totals`. Comparing the Core's totals
   from before and after does not work: the basket is also priced on the menu and item screens, so a
   totals call after the change may already carry the new price, a line added from an old item
   screen has no earlier price, and after a `VALIDATION_FAILED` there are no line prices at all.

### 5.5 "Seu pedido"

```
┌───────────────────────────────────────────┐
│ ⓘ Um de seus itens mudou, confira a       │
│   descrição!                              │
├───────────────────────────────────────────┤
│ Bauru                [Mudou]              │
│ Ovo · Sem: Presunto                       │
│ Editar  Remover                 − 1 +     │
├───────────────────────────────────────────┤
│ Caldo de cana        [Escolha: Gelo]      │
│ 300 ml, Limão                             │
│ Editar  Remover                 − 1 +     │
└───────────────────────────────────────────┘
  Total                                  —
  [ Escolher como pagar ]  ← off
```

- The message sits above the lines, in the info tone of the payment's "O valor mudou" screen, not
  the danger tone of an error. It shows while any line carries a "Mudou" or "Escolha" tag.
- "Mudou" goes away when the guest edits and saves that line, or removes it.
- "Escolha: {grupo}" goes away when the guest saves the line with the choice made. "Editar" opens
  the item screen with the line on the new menu, so the new group is there to pick.
- While any line needs a choice, the basket is not priced (the Core would refuse it): the total
  shows "—" and "Escolher como pagar" is off. Lines keep the last price the Core gave them.
- Tags and the message live in the journey state; a new journey starts clean.
- New strings, pt-BR / en:
  - `basket.menuChanged`: "Um de seus itens mudou, confira a descrição!" / "One of your items
    changed. Check its description!"
  - `basket.lineChanged`: "Mudou" / "Changed"
  - `basket.lineNeedsChoice`: "Escolha: {group}" / "Choose: {group}"

### 5.6 What stays as it is

- The coupon stays on the basket; pricing after the refresh carries it as after any edit.
- `BASKET_CHANGED` at payment ("O valor mudou") stays: it covers a change between "Seu pedido" and
  the payment.
- `ITEM_UNAVAILABLE` and the "gone" line keep their current messages.

## 6. Tests

Pure fitting, with the real cases of 10 Dec 2026:

- Bauru with "Ovo" and "Sem: Presunto", `ing-queijo` → `ing-mussarela`: `changed`; picks
  `ing-mussarela`, `ing-tomate`, `ing-oregano`, `add-ovo`; kitchen note still "sem Presunto".
- Pão na chapa with "Ovo" ×2 after the group swap: "Ovo" kept with quantity 2; the old
  `ing-queijo` default is gone: `changed`.
- Caldo de cana line after `grp-gelo` (required, no default) appears: `needsChoice` "Gelo".
- A paid extra deleted from the menu: dropped, `changed`.
- A paid extra switched off ("Acabou"): dropped, `changed`. A default ingredient switched off:
  not picked, `changed`. The product itself switched off: untouched (the Core's `ITEM_UNAVAILABLE`).
- The product's price, or a kept option's price, changed in the menu: `changed`, picks untouched.
- Option still there, max lowered: quantity cut, `changed`.
- Product missing: `gone`.
- Nothing changed but the description: `same`.
- Language change on an unchanged menu: every line `same`.

Journey and screens:

- "Seu pedido" opens, `refreshMenu` answers `changed: false`: no message, the total already shown
  stays, no extra totals call; pay is on once the check is back.
- `refreshMenu` changed: message, tags, totals with the fitted lines.
- `refreshMenu` fails: no message, today's behaviour.
- On "Seu pedido", totals `VALIDATION_FAILED` → refresh → changed → priced again; unchanged →
  today's error, once (no loop).
- On the menu or item screen, totals `VALIDATION_FAILED`: no refresh, the menu is not swapped.
- A line needing a choice: total "—", pay off; after editing it, priced and pay on.
- Price-only change: tag on that line as soon as the new menu arrives.

## 7. Left to the builder

- Names of the new action, files and reducer actions.
- Where the fitting lives (`builder.ts` next to `swapTo`, or its own file) and how it shares code
  with `lineToDraft`.
- The exact look of the message and tags, within the existing basket-screen components and tones.
- How "Escolher como pagar" waits for the check (5.2), and what happens when a check comes back
  after the guest has left "Seu pedido" (apply it, or drop it and check again on the next open).
- Whether lines that become identical after fitting merge into one.
