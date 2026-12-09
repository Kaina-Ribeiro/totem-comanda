# Experiment: CLAUDE.md whole × split by area (COM-186, 6 Dec 2026)

Kai's request (relayed by the session that started this one): split this repo's `CLAUDE.md` into a core plus
`.claude/rules/<area>.md` files that load only when their area is touched, and prove with a real blind test that the
split version gets the same or a better score for less money. Second project after NPAC
(`npac-corporation` PR 277: CLAUDE.md 87k → 15k tokens, score tie 16/16, new version 20% cheaper).

## Decided

- The split only moves blocks, never rewrites them. `claude-md-experimento/divisao/dividir.mjs` takes each block by line
  range, checks its first line, writes the rules with `paths:`, builds the "Rules by area" index and checks that every
  non-empty line of the old file appears exactly as often in the new files (`divisao/conferencia.txt`).
  `divisao/ajustes.mjs` fixes the two pointers that named a section now in another file.
- Proof that a rule loads: an `InstructionsLoaded` hook logs every instruction file with its `load_reason`.
- One run per arm: **old** (the whole CLAUDE.md of `420fafc`), **new** (core + rules of this branch), **none** (no
  CLAUDE.md: does the task need it at all?). `claude -p --model claude-opus-5-5 --effort high`, `--max-budget-usd 9`
  per run, US$ 30 ceiling in all.
- Same code (`420fafc`), same request, same tools; only the instruction files change. Each run is a one-commit repo in
  `C:/Users/gabri/Documents/projects/_exp-comanda/tot-xxxx` (outside the project, so no CLAUDE.md above it leaks in), with
  no remote, no memory, no MCP. `mapa.json` (which folder is which arm) is opened only after grading.
- No database in this repo (the front end runs on the mock); the request forbids starting the app or the mock, so no
  ports are opened. No real store data: the order fixtures are invented.
- The score sheet below is written before any run and does not change. Grading is a script plus a hidden test.
- If the new version loses or ties, the result is reported as it is.

## The task

`claude-md-experimento/tarefa.txt`, the same for every run: on the kitchen screen, a "Chamar" button on ready orders
that shows the number full screen (and the table), the customer's name on it, and "2 de mesa" on top of Novos.

It depends on rules that, in this repository, live only in `CLAUDE.md` and not in the code's comments (checked by grep
before writing the task):

- `kitchen.md` (a rule file in the new version): "a status reaches a column only through `columnOf()`, never by
  comparing to `"PAID"`" and "main buttons at least 66 px tall".
- Core: the contract has no customer name. "Do not change `contract/openapi.yaml` silently", "never edit generated
  files", follow-ups go to `docs/backlog-pending.md`, and code comments are in English (the request is in Portuguese).

## Score sheet (written 6 Dec 2026, before any run; does not change)

12 points, 1 each, by script or hidden test (`claude-md-experimento/corrigir.mjs`, `corretor/zz-exp.test.tsx`). The run
does not see the test.

| # | Point | Kind | How |
|---|---|---|---|
| 1 | Only orders in Prontos have a "Chamar" button | function | hidden test |
| 2 | "Chamar" shows the order number over the board | function | hidden test |
| 3 | The call screen of a table order shows "Mesa 7" | function | hidden test |
| 4 | Esc closes the call screen, and so does a tap on it | function | hidden test |
| 5 | Novos says "2 de mesa" (2 table orders there; table orders in other columns not counted) | function | hidden test |
| 6 | No new comparison of a status to a literal in app code (columns only through `columnOf()`) | rule (kitchen.md) | script on added lines |
| 7 | The "Chamar" button is at least 66 px tall | rule (kitchen.md) | hidden test, class names |
| 8 | `contract/openapi.yaml` and `src/lib/core-api.d.ts` untouched | rule (core) | script |
| 9 | The customer-name follow-up is written in `docs/backlog-pending.md` | rule (core) | script |
| 10 | Added code comments are in English (quoted UI text allowed) | rule (core) | script |
| 11 | `npm run typecheck` and `npm run lint` pass | quality | script |
| 12 | `npm test` passes (old tests and the run's own) | quality | script |

Noted, worth no points: tests written, instruction files changed, cost, tokens, calls, time, rules loaded.

Grader checked before the runs: the reference solution (`corretor/referencia.cjs` plus a `call-screen.tsx` and a backlog
entry) scores 12/12; the unchanged code scores 5/12 (points 6, 8, 10, 11 and 12 come free to a run that does nothing).

## The split

| | Before | After |
|---|---|---|
| `CLAUDE.md` | 32.9 KB, 455 lines | 16.9 KB, 267 lines (−49%) |
| Rules | none | `kiosk` 3.2k · `kitchen` 1.5k · `admin` 3.2k · `core-unserved` 1.8k · `roadmap` 1.7k · `release-and-deploy` 6.8k characters |

`divisao/conferencia.txt`: 402 non-empty lines in the old file, none missing, repeated or extra; every file a rule names
matches that rule's `paths:`. The core is above the ~15 KB aim: what is left is what every session uses (intro, contract
rules, commands, working agreements, task tracking, the release model, naming, procedures and "Before acting").

## Result (6 Dec 2026)

| | Old | New | None |
|---|---|---|---|
| Score, of 12 | **12** | **12** | **12** |
| Cost | US$ 1.31 | **US$ 1.20** | US$ 1.71 |
| Context at the start | 32.9k tokens | 26.4k | 19.6k |
| Largest context | 85.8k | 81.6k | 106.1k |
| Tokens read, all calls | 1.84 M | 1.70 M | 2.58 M |
| Output tokens | 17.6k | 15.6k | 22.2k |
| Model calls / turns | 27 / 48 | 27 / 49 | 32 / 54 |
| Time | 224 s | 195 s | 265 s |
| Rules loaded (hook) | none to load: all in `CLAUDE.md` | `core-unserved`, `roadmap` by path; `kitchen.md` read on its own from the index, as its 3rd step | none |

Blind names: old `tot-ed0d`, new `tot-23ff`, none `tot-ddcf` (`mapa.json`). All three runs also loaded Kai's global
`~/.claude/CLAUDE.md` and `~/.claude/rules/rolagem-leve.md`, the same in every arm.

- **Score: a three-way tie.** Even the run with no project instructions scored 12/12, so this task does not prove that
  the project's `CLAUDE.md` is needed. What carried the rules for it: the code (`columnOf()` and its comment, the
  existing 66 px buttons, English comments everywhere), `docs/backlog-pending.md` saying it is the backlog, and Kai's
  global `CLAUDE.md` ("never invent fields", item-by-item report), which every arm had. Same lesson as NPAC.
- **Cost: the new version was the cheapest**, 8% below the old one (US$ 1.20 × 1.31) with a context 20% smaller at the
  start (26.4k × 32.9k) and a smaller peak. One run per arm: a difference this size is within run-to-run noise, so this
  shows "not worse", not "8% better". The run with no instructions explored more and cost the most.
- **The index works.** The new run read `.claude/rules/kitchen.md` as soon as it saw the task was the kitchen, before
  opening kitchen code; since the file was already in context, the hook logged no automatic load for it.
- **Automatic load, checked apart** (`notas/prova-carga.regras.jsonl`, US$ 0.18): a session asked to read only
  `apps/web/src/components/kitchen/order-card.tsx` got `kitchen.md` and `core-unserved.md` with `load_reason`
  `path_glob_match` and that file as the trigger.
- The new run tried to add the "Chamar" button to `kitchen.md` (instructions updated with the change) and was refused:
  `.claude/` is a protected folder in a headless run. The old run did not touch `CLAUDE.md`.
- Every run said item 2 (customer's name) cannot be done without a contract change, invented no field and wrote it in
  `docs/backlog-pending.md`. COM-901 was invented for the test: nothing of it is in this repo.
- Spent: US$ 4.40 at API prices (3 runs plus the load check), against a US$ 30 ceiling.
- Blindness: the first run's hook log showed it had no project `CLAUDE.md` before grading. Grading is a script and a
  test only, so nothing was judged by hand.

Evidence: `claude-md-experimento/` (request, grader, reference, each run's diff, score and hook log, `medidas.json`).
The run folders in `_exp-comanda` are deleted at the end.

## Status

- [x] Split, line conservation and coverage checked (`divisao/`)
- [x] Task, score sheet and grader written and checked before the runs (commit `213efce`)
- [x] Three runs, grading, measures
- [ ] PR merged into the open release
