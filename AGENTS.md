# AGENTS.md — Comanda

This file is for coding agents that read `AGENTS.md` (Codex and others). The instructions for
working in this repository live in **[`CLAUDE.md`](CLAUDE.md)** and in the area files of
`.claude/rules/` it lists under "Rules by area". Read `CLAUDE.md` first, then the area file of
what you touch (kiosk, kitchen, back office, …), and follow them as if they were this file. They
cover the pilot's scope, the architecture, the contract rules, the commands, the working agreements
and the release flow.

Pointers it relies on:

- The API contract: `contract/openapi.yaml` and `contract/README.md`.
- The pilot: `docs/pilot-v2/SPEC.md`.
- Running the project locally: `README.md`. The release flow in full: `RELEASING.md`.
- The backlog: `docs/backlog-pending.md` (no tracker since 13 Nov 2026; see CLAUDE.md).

Do not copy rules into this file: change `CLAUDE.md` or the area file instead, so they can never
disagree.
