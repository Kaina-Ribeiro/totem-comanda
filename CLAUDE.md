# CLAUDE.md — Comanda

Comanda is a self-service ordering kiosk ("totem") for a single shop, the first real test:
**A Casa do Pastel**, a simple pastelaria in the Mercado Municipal of Campos do Jordão, run by
Bruno's mother (Kai and Bruno, 28 Nov 2026; until then the first client was a bakery, and older
docs still say "bakery").
Guests order on a vertical touch screen, pay, and pick up at the counter. There is also a
kitchen screen and a back office for the owner.

**The pilot** (`docs/pilot-v2/SPEC.md`, decided by Kai and the partner 5–6 Nov 2026) is a basic
ordering kiosk on the v2 data models of `docs/v2-research/MODELS.md`: see the menu, choose, pay with
Pix or card (Mercado Pago Pix + Point, called only by the Core API), and the order reaches the kitchen after
payment. An order is `DINEIN` or, since contract 2.3.0 (`docs/specs/2026-12-09-casa-do-pastel-totem-comanda-design.md`),
`TAKE_OUT`. No NFC-e: the success screen shows the invoice notice ("Se quiser
nota fiscal, dirija-se ao caixa."). No tax. Availability is plain on/off.

**The waiter app and the table QR menu** are a second front end, `comanda_app`, built by Luiz on the
same Core API, with its own contract in the Core API repository (`contract/waiter.yaml`; Kai,
28 Nov 2026). Waiters send orders to a table's check. For this repository that means contract
`2.1.0`: the kitchen shows table orders (status `PLACED`, with `tableNumber`), and the back office
edits the store's tables (`listTables` / `replaceTables`). Checks, payment of checks and staff stay
in the Core API and the waiter app, out of this repository. The plan is
`docs/plans/waiter-app-support.md` (spec `docs/specs/2026-11-28-waiter-app-support-design.md`).

Two people build it:
- **Kai** (you work with him): the Next.js app — kiosk, kitchen and back-office screens, and the BFF.
- **Bruno** (the partner): the Core API, in **Java**, and the PostgreSQL database. Do not write
  back-end code unless Kai asks.

The Core API was planned in Go and Bruno moved it to Java (Kai, 11 Nov 2026), before any of it was
written. `contract/openapi.yaml`, older docs and code comments still say "Go" for the Core API: read
it as "the Core API". The contract itself does not depend on the language.

Talk to Kai in Brazilian Portuguese, casual and direct. Code, comments, commits and docs in English.

## Read first, in this order

1. `docs/pilot-v2/SPEC.md` — the pilot: scope, decisions, what changed from the original plan.
   `docs/plan.md` — original MVP scope, architecture, phases, decisions, risks (the SPEC wins).
2. `contract/openapi.yaml` and `contract/README.md` — the API contract with the Core API.
3. `docs/data-model-and-api.md` — entities, business rules, open questions.
4. `docs/prototype/README.md` and `docs/prototype/screens/*.png` — the approved visual design.
5. `docs/specs/` — functional specs of the reference kiosk: how each screen behaves.
   IDs: `F-` features, `FR-` requirements, `BR-` business rules, `SCR-` screens,
   `ENT-` entities, `OP-` backend operations.

When sources disagree: **contract > pilot SPEC > plan > prototype > specs.** The specs describe a Windows +
Electron kiosk with a local service; the plan replaces that with a thin client (below) and cuts
scope. Use the specs for screen behaviour, rules and field names, not for architecture.

## Rules by area

Each file in `.claude/rules/` loads by itself when the session opens a file of its area (the `paths:` at its top).
A question or a plan that opens no code: read the area's file before answering.

- `kiosk.md`: prototype sizes, ARM board performance, menu photos and caches, kiosk colours and fonts
- `kitchen.md`: dark large-type look, card states, sizes, table orders on the board
- `admin.md`: prices in forms, `<Select>` and photos, menu editor readers, "Mesas", groups, skeletons
- `core-unserved.md`: what the Core API serves today on itodev, and hiding the controls it lacks (`isServed()`)
- `roadmap.md`: project phases, hardware last, payment in the pilot, `x-phase` in the contract
- `release-and-deploy.md`: where it stands (what is in prod), master, release kit, rulesets and token, auto-merge, Cubeship prod and itodev, deploy gate

## Architecture

```
Kiosk (Orange Pi, Debian, Chromium --kiosk, 1080x1920 portrait)
   │ HTTPS
   ▼
Next.js app (server)  ── BFF: Route Handlers, Server Actions, Server Components
   │ REST/JSON /v2, generated client from contract/openapi.yaml
   ▼
Core API (Java, Bruno) ── PostgreSQL       all in Docker on one server
```

- Nothing is installed on the kiosk except Chromium, the touch bridge (`infra/kiosk/touch-bridge.py`,
  an input shim for touch panels that report as a mouse) and, optionally, one small print service
  (`infra/kiosk/receipt-printer.py`: standard-library Python that prints the guest's order paper
  from the Core API's queue; Bruno decided on 24 Dec 2026 that the board also runs it). No
  Electron, no other local service.
- One Next.js app serves three areas behind three logins: `/kiosk` (device), `/kitchen` (device),
  `/admin` (owner).
- The BFF formats and combines. **Prices, discounts, menu availability and order numbers are
  decided only by the Core API.** Never compute them in the front end beyond display.
- Device and owner tokens stay on the server (HttpOnly cookies). The browser never sees them.

## Stack

- Next.js 16 (App Router), React 19, TypeScript `strict`.
- Tailwind CSS v4. Fonts with `next/font`: **Fraunces** (display) and **Manrope** (text) in the
  back office; the kiosk has its own, **Baloo 2** (display) and **Nunito** (text), loaded in
  `src/app/kiosk/layout.tsx`; the kitchen has **Atkinson Hyperlegible** (made for low vision),
  loaded in `src/app/kitchen/layout.tsx`.
- `openapi-typescript` + `openapi-fetch` for the Core API client, in server-only modules.
- Serwist for the service worker (app shell and image cache). The MVP offline behaviour is a
  "temporarily offline" screen, not an offline order queue.
- React Compiler on. No animation library, no CSS-in-JS runtime.
- Ask Kai before adding any other production dependency.

## Repository layout

```
CLAUDE.md
AGENTS.md                 points other coding agents (Codex …) here; keep every rule in CLAUDE.md or .claude/rules
README.md                 how to run the project locally, from zero
RELEASING.md              the release flow in full
contract/openapi.yaml     source of truth for the API; change only by PR, both partners approve
contract/README.md        how both sides use the contract; what the Core API must do
docs/                     plan, data model, specs, prototype (read-only reference)
apps/web/                 the Next.js app: kiosk, kitchen, back office and the BFF
  src/lib/core-api.d.ts   generated, never edit by hand
  mock/                   the stateful mock Core API (routes in mock/v2)
deploy/cubeship/          Dockerfiles of the `web` and `mock` apps
infra/kiosk/              kiosk board setup kit, with the optional print service (phase 4)
infra/counter-printer/    Windows print program for the counter PC: prints each environment's order tickets
```

The Core API's code is not in this repository yet; where it will live is Bruno's call.

## Contract rules (short version; full list in `contract/README.md`)

- The totem's contract is `contract/openapi.yaml` (v2 models); every path is under `/v2`. There is
  no v1. The waiter app's contract lives in the Core API repository and reuses `MenuResponse`,
  `OrderItem`, `CheckItem`, `OrderStatus` and `Problem` from ours: changing one changes both.
- Money is a JSON number in decimal BRL (`9.50` = R$ 9,50), never cents. Display it with
  `formatMoney()` (`src/lib/format/money.ts`); the Core API computes every amount.
- The kiosk sends entity ids, never prices; the Core API prices the basket (`POST /v2/totals`).
- Errors are `application/problem+json`; switch on `code`, never on `title`.
- `POST /v2/payments` and `POST /v2/orders` need an `Idempotency-Key` (UUID per attempt).
- `orderType` is `DINEIN` or `TAKE_OUT` (2.3.0): the menu loads per type, prices use that type's
  override, the order keeps the type charged, and the kitchen shows "PARA LEVAR". Behind `take-out`
  in `CORE_UNSERVED` (`.claude/rules/core-unserved.md`). Table orders are always `DINEIN`.
- A kiosk order starts `PAID`. A table order (sent by a waiter, paid when its check closes) starts
  `PLACED`, with `tableNumber` and no `basketId`; the kitchen moves it like a paid one, and it cannot
  be cancelled. The totem computes nothing about tables or checks.
- Config and menu return an `ETag`; send `If-None-Match`.
- Guest endpoints take `language` (`pt-BR` or `en`) and return resolved text.

## Design

Every other screen (new kiosk states, kitchen, back office on desktop and phone, and the waiter and
table QR code apps) is in one canvas, sources in `docs/prototype/full/project/`; the README's "Full
canvas" section lists them. Only the 12 kiosk screens are approved: the rest is a proposal, and
the waiter and QR apps are Luiz's front end (`comanda_app`), not this repository. A desktop screen and its phone version share the number
(`A2-Pedidos` ↔ `M2-Pedidos`).

## Commands

Running the project from zero (Node version, `.env.local`, the two terminals, test logins) is in
`README.md`; keep it current when a command or an environment variable changes.

```bash
# Stateful mock Core API (apps/web/mock) behind Prism, which validates every call against the
# contract. Front end and BFF are built against it until the Core API exists. In apps/web:
npm run mock        # one Prism on :4010 (contract/openapi.yaml): CORE_API_URL=http://localhost:4010,
                    # MOCK_CONTROL_URL=http://localhost:4020/__mock; routes live in mock/v2
npm run mock:orders -- 3                # with the mock running: 3 paid kiosk orders now (kitchen, report)
npm run mock:orders -- 3 --days-ago 7   # ...on the same weekday last week (Início, Relatório)
npm run mock:orders -- 2 --table 7      # 2 table orders on table 7 (PLACED by WAITER, no payment),
                                        # through POST /__mock/table-orders {"tableNumber", "items"};
                                        # the table then has an open check until the scenario resets
npm run mock:orders -- 2 --take-out     # 2 paid take-out (TAKE_OUT) kiosk orders
# A browser is one device and opens only its area (a kiosk browser sent to /kitchen lands on
# /kiosk). In dev with the mock, "Totem" and "Cozinha" on / pair this browser as the mock's
# device of that kind first.
# Extend apps/web/mock with the operations each story needs; Prism flags any drift from the contract.
# The mock's menu is A Casa do Pastel's (mock/v2/seed-casa-do-pastel.ts, photos in
# mock/media/casa-do-pastel cropped from its Instagram, invented prices and some invented flavours)
# in front of the MODELS 5.20 reference menu; MOCK_MENU=abigail puts Abigail Coffee's menu there
# instead (mock/v2/seed-abigail.ts); MOCK_MENU=reference keeps only the reference menu, which is
# how vitest runs (vitest.config.mts), so tests assert on MODELS 5.20 alone.
# Mercado Pago is simulated: MOCK_PAYMENT_OUTCOME=APPROVED|DECLINED|EXPIRED|NONE (default APPROVED)
# after MOCK_PAYMENT_DELAY_MS (3000); POST /__mock/payments/{id} {"outcome": …} decides one session.
# To see a Pix or card outcome, run the mock with MOCK_PAYMENT_OUTCOME=NONE and decide the waiting
# session from /dev/mock (or POST /__mock/payments/{id}).
npm run mock:smoke                      # with the mock running: every operation through Prism
# Guest paper (contract 2.5.0): each new kiosk order queues a paper for its device, served at
# GET /v2/receipts/next for 10 minutes (mock/v2/receipt.ts); with no print program asking it ages out.
# To print on a bench board on the LAN: PRISM_HOST=0.0.0.0 npm run mock (default 127.0.0.1, bench only).
# The kitchen reads order lines through src/lib/kitchen/order.ts (one line per unit merged). The
# Core API prices the basket (POST /v2/totals) after every change; draftPrice is display only.
# Ingredients kept are sent; one taken out comes back in CheckItem.removed (contract 2.4.0). While
# CORE_UNSERVED lists option-kinds the kiosk also writes "sem Tomate" in specialNotes (toOrderItems).
# Ports taken by another worktree? MOCK_PORT and PRISM_PORT move the mock (then set CORE_API_URL
# and MOCK_CONTROL_URL to match).

# The service worker's caches and the photo warm-up run only in a production build. To see them
# locally, with the mock running (`web-prod` in .claude/launch.json):
npm run build && npm run start

# Regenerate API types after any contract change (in apps/web)
npm run gen:api        # contract/openapi.yaml → src/lib/core-api.d.ts

# Lint the contract
npx @redocly/cli lint contract/openapi.yaml

# Checks, in apps/web. CI (`pr-checks / checks`) runs only lint and typecheck, so run the tests yourself.
npm run typecheck && npm run lint && npm test
```

## Working agreements

- Do not change `contract/openapi.yaml` silently. Propose the change to Kai first; it needs the
  partner's approval.
- Never edit generated files.
- Open questions. Settled by the pilot SPEC (section 9) and the contract: order number reset (per
  business day), offline ("Temporariamente offline" screen), device pairing (id + secret at
  `/setup`), `waitTime` (the owner's minutes for the pace) and a price changed mid-order
  (`409 BASKET_CHANGED`, the guest confirms the new total). Still open: where menu pictures are
  served (the contract has no `GET /media/...`; the BFF reads `CORE_MEDIA_URL`, isolated in
  `src/app/media/[...path]/route.ts`), where the device secret lives on the Core side, and the
  fiscal fields (no NFC-e in the pilot). Do not guess an answer into the code; ask Kai, or isolate
  it behind one clearly named function.
- Out of scope for the pilot (SPEC D-10, D-13, D-14; D-7 lifted for take-out only): pickup, delivery, NFC-e, tax, checks and
  staff (the waiter app's, in the Core API), loyalty, Scan-and-Go and staff age approval,
  split bill, guest walks away, accessibility mode, tips, other payment methods, digital receipts,
  multi-brand.
- Keep changes small and phase by phase. After each step, say what changed and how to check it.

## Task tracking

**No tracker** (Kai, 13 Nov 2026): Linear is abandoned (the free plan ran out of issues) and is not
read or updated any more. Do not use the `linear-backlog` skill.

- Ticket ids keep the `COM-n` shape, because the release kit's `conventions` check needs one in
  the branch and the PR title. A new piece of work takes the next number after the highest `COM-n`
  in git: `git log --all --format=%s | grep -oE "COM-[0-9]+" | sort -t- -k2 -n | tail -1`, plus one
  (COM-175 was the first after Linear).
- Name branches and commits per the release flow below (`fix/COM-175-short-name`,
  `fix(COM-175): summary`). The PR description says what the work is; it is the only record.
- Bugs, tech debt and follow-ups found while working go in `docs/backlog-pending.md` (type, pt-BR
  title, 1–2 lines of context, related id, fixed or not). It is the backlog now: remove an entry
  when its fix merges.
- Issues numbered before COM-175 with Bruno's back-end work (e.g. COM-12) stay his: do not
  implement the Core API.

## Release flow — always follow this

Kai's standing rule (31 Oct 2026). You manage branches, PRs, tags and deploys for this repository.
Follow these rules exactly. If a request conflicts with them, stop and say which rule it breaks.

### Model
- Version lines: `release/vX.Y` (next version) and `hotfix/vX.Y` (fix for what's in prod).
- `master` = what's in prod. Only `release/vX.Y` and `hotfix/vX.Y` merge into it.
- Tags follow SemVer: `vX.Y.Z-rc` = release candidate, `vX.Y.Z` = shipped. Every rc takes the
  next patch (`v0.2.0-rc`, `v0.2.1-rc`, …) and the final is the last rc without `-rc`.
  Tags, GitHub releases, new version-line branches and sync PRs are created by
  automation (`.github/workflows/release.yml` → the kit's `release.mjs`).
  **Never create, move or delete a tag by hand.**

### Naming
- Branch: `<type>/<TICKET>-short-name`. Types: feat, fix, chore, refactor, perf, docs, test, ci, build, revert.
- PR title / commit: Conventional Commits → `type(TICKET): summary`, imperative, lowercase.
  Here the ticket is a `COM-n` id (see Task tracking): `feat/COM-9-heartbeat`, `feat(COM-9): send device heartbeat`.

### Procedures
1. **Feature/fix:** find the open release it ships in (`release/vX.Y` not merged into master;
   ask if more than one fits). Branch from it, PR into it, **squash** merge.
   The merge auto-tags the next `vX.Y.Z-rc`.
2. **Remove a feature from a release:** revert PR in that release (GitHub "Revert");
   reapply in the next release by reverting the revert.
3. **New release:** run Actions → Release → `cut-release`. Never create `release/*` by hand.
   It branches from the newest open release (or master if none).
4. **Release day:** deploy the line's last rc to prod first (see Deploy in `.claude/rules/release-and-deploy.md`), then PR
   `release/vX.Y → master`, **merge commit** (never squash/rebase). The merge auto-tags the last
   rc's version (`v0.2.1-rc` → `v0.2.1`) with release notes; it refuses while prod runs another tag.
5. **Hotfix:** Actions → Release → `cut-hotfix` (branches from the final tag in prod).
   Fix PRs into `hotfix/vX.Y` (squash) → test the rc → PR into master (merge commit).
6. **Sync PRs** (`chore(sync): merge A into B`, opened automatically): review, merge with
   **merge commit**. Resolve conflicts on a branch off the target, never on the source.

### Before acting
- Run `git fetch --all --tags` first; reason from remote state, not local.
- Confirm with Kai before anything outward-facing: push, opening/merging PRs,
  running workflows, deploying, changing repo settings.
- Never push directly to master, release/* or hotfix/*. Never force-push them.
- If something looks off (a release branch not based on the previous open release,
  a final tag whose code differs from its last rc, a manual tag), report it before continuing.

