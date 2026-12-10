---
paths:
  - 'RELEASING.md'
  - '.github/**'
  - 'deploy/**'
---

# Where it stands and the release flow: how this repo applies it, deploy, setup

**Where it stands (10 Dec 2026, `v0.11.9` in prod):** the kiosk, the kitchen screen, the back office
and the BFF are built and run end to end against the stateful mock, on contract `2.4.0` (2.2.0 added
the store's opening screen, 2.3.0 take-out orders, 2.4.0 the option kinds). Prod has the pastelaria's
look (COM-176), the large-type kitchen (COM-178), table orders with "Mesas" (COM-179–181), the menu
editor by hierarchy (COM-187–196), the opening screen (COM-197–199), the reconnect fixes (COM-201),
subcategory tiles (COM-202), take-out (COM-203–204), the shop's kiosk feedback (COM-205) and, with
`v0.11.9`, "Com:"/"Sem:" (COM-208) and the basket fitted to a menu changed mid-order (COM-209); it sets
no `CORE_UNSERVED`, so every control shows there, against the mock. The mock keeps everything in
memory: every prod deploy or restart puts its seed menu back and drops orders and the owner's edits.
**itodev is the test stage again** (Kai, 10 Dec 2026, reversing his 9 Dec "deploy straight to prod"):
every rc deploys there by itself, and before asking for prod the whole flow is run there (kiosk,
kitchen, back office, one login per role, against Bruno's Core API). Prod moves to the Core API only
once it has a real payment provider and a way to create the store, owner and devices without the test
seed (the Core API's own rules). Waiter support on the Core API side (phase 4 of
`docs/plans/waiter-app-support.md`) waits on Bruno.

**How this repo applies it** (details and setup in `RELEASING.md`):
- The default/prod branch was renamed `main` → `master` on 31 Oct 2026 (Kai's decision).
- Automation comes from the release kit (`Kaina-Ribeiro/release-kit`, COM-70), the same in every
  repo: `.github/workflows/release.yml`, `deploy.yml` and `pr-checks.yml` are short callers of
  the kit's reusable workflows pinned at `@v1`, whose `release.mjs` holds the logic. Callers and
  `RELEASING.md` were last reinstalled from kit `v1.4.0` (COM-188, 7 Dec 2026). No copy of it
  lives in this repo: to run it locally, fetch it into `.git/release.mjs` (command at the top of
  `RELEASING.md`). CI jobs `pr-checks / checks` and `pr-checks / conventions`, rulesets in
  `.github/rulesets/*.json`. Never edit these files here: change the kit (a fix under `@v1`
  arrives without a PR) and reinstall with its `install.sh` when the callers change. Rulesets and the
  `RELEASE_TOKEN` secret are applied only with Kai's yes.
- Applied rulesets differ from the kit's JSON on purpose (Kai, 4 Nov 2026): **no required
  approval** (Kai merges alone), and the `v*` tag ruleset lets only admins bypass, because GitHub
  refuses the Actions app as a bypass actor on a personal-account repo. So `RELEASE_TOKEN` must be
  an admin's token (Kai's; Pull requests + Contents read/write) or rc/final tags fail to push.
  The version-lines ruleset also has the admin role as bypass (`always`, 4 Nov 2026), so the
  workflow can delete a shipped `release/*` or `hotfix/*` branch. Never reapply `.github/rulesets/*.json` here as they are. Kai manages tokens himself: never ask
  for, read or handle a token value.
- GitHub auto-merge is allowed on the repo (Kai, 13 Nov 2026): a work PR into `release/*` or
  `hotfix/*` gets squash auto-merge when it opens, so it lands on green CI. Merged branches are not
  deleted by GitHub (`delete_branch_on_merge` is off): delete them after the merge.
- Deploy is Cubeship (`deploy/cubeship`), not Jenkins. The apps `comanda/production/web` and
  `comanda/production/mock` build from a tag (`ref: v0.1.0` since 31 Oct 2026), never a branch.
  On release day prod takes the open line's last rc, with Kai's confirmation: Actions → Deploy,
  stage `prod` (needs `DEPLOY_PROD_APPS="comanda/production/mock comanda/production/web"`,
  `DEPLOY_URL` and the Cubeship key); then the merge into master tags it final. Run Deploy from
  the release branch: its caller is the one that runs (on master since the v0.11 merge, 10 Dec 2026).
  The key is the secret `CUBESHIP_TOKEN` (no `DEPLOY_TOKEN` here; secrets cannot be copied): the
  callers pass it when `DEPLOY_TOKEN` is empty since COM-172 (kit v1.4.1). The callers from COM-188
  to COM-172 passed only `DEPLOY_TOKEN`, so every deploy-test and final failed from 7 to 10 Dec.
  Without those variables, deploy by hand after `node .git/release.mjs deploy-check <rc> --prod` passes.
- Test stage is the Cubeship environment `itodev` (5 Nov 2026, COM-70): apps `comanda/itodev/mock`
  and `comanda/itodev/web`, same Dockerfiles as prod, at https://comanda-itodev.13-140-33-41.sslip.io
  (prod: https://comanda.13-140-33-41.sslip.io; the instance moved from `5.189.167.204`, and the
  Cubeship app list is the source of truth for the address). `web` is limited to 1 CPU like prod and
  keeps the image optimizer's cache in a volume at `/repo/apps/web/.next/cache/images` (12 Nov 2026,
  COM-173), so resized photos survive a deploy; an app with a volume stops before the new container
  starts, so each deploy has a short gap. Prod's `web` has the same volume since 13 Nov 2026
  (COM-173), mounted from its next deploy (a `v0.6.x` tag; the `v0.5.2` image lacks the directory).
  Prod deploys are always done outside opening hours (Kai, 13 Nov 2026), so those few seconds
  without answers are accepted. The itodev volume is not needed and stays only until Kai removes
  it in the Cubeship panel (no tool removes a volume).
  `DEPLOY_TEST_APPS="comanda/itodev/mock comanda/itodev/web"`, so every new rc deploys there by
  itself (mock first). `web` has its own `DEVICE_COOKIE_SECRET`. Since 28 Nov 2026 it reaches the
  Core API (`comanda/itodev/core-api`, internal host `cubeship-comanda-itodev-core-api`, port 8080,
  deployed by Bruno from his own repository, not by this flow) instead of the mock, so a browser
  pairs at `/setup` with the Core API's seeded devices (the README's test logins) and
  `MOCK_AUTO_DEVICES` no longer applies; the `mock` app still deploys there and is unused.
- `v0.1.0` is an annotated tag created by hand (Kai, 30 Oct 2026) on `b230cce`, before this flow;
  it has no rc, so the gate refuses it for prod.

### Deploy (Cubeship here; the original flow named Jenkins `dev_tag` + `environment`)
Every stage runs a tag, never a branch name. `release.mjs deploy-check <tag> [--prod]` is the gate.
- Test stages: any `vX.Y.Z-rc` (or final tag), any time. On Cubeship: `itodev` (see above).
- `prod`, on release day: the open line's **last** rc, deployed before the release PR merges
  (Actions → Deploy, stage `prod`, run from the release branch); the merge then tags
  it final. An older rc is refused.
- `prod`, rollback: a final `vX.Y.Z` whose code equals its `-rc`.
- Never deploy a branch name, or an rc that is not the line's last, to prod.

### If this repo doesn't have the automation yet
Set it up, adapted to the repo (same behavior, no repo-specific values in the script):
- `.github/scripts/release.mjs` with commands `rc`, `final`, `sync`, `cut-release`,
  `cut-hotfix`, and `--dry-run`. Every rc takes the next patch (`vX.Y.0-rc`,
  `vX.Y.1-rc`, …); the final is the last rc without `-rc`.
- `.github/workflows/release.yml`: on push to `release/v*`/`hotfix/v*` → `rc` + `sync`;
  on PR merged into master from those branches → `final`; `workflow_dispatch` → cut.
- CI job `checks` (install, lint, type-check) and job `conventions` (branch name, PR title,
  only version lines into master) on every PR.
- Rulesets: master (PR, 1 approval, `checks` + `conventions`, merge commit only, no force
  push/delete); release/hotfix (same, squash + merge allowed); `v*` tags (only GitHub
  Actions, app id 15368, and admins can create/update/delete).
- Deploy gate: test stages take release tags only; prod takes only `vX.Y.Z` whose
  tree equals its `vX.Y.Z-rc`.
- A `RELEASING.md` with these rules. Test the script with `--dry-run` on real tags before
  opening the PR, and don't apply settings without Kai's approval.
