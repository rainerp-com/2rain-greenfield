# AGENTS.md — operating doctrine

The one doctrine for every agent in this repository. If it conflicts with the
plan or an accepted ADR, say so and stop; do not improvise.

## 1. What this repository is

- The greenfield north-star ERP. Authority order:
  `docs/greenfield-north-star-erp-platform-plan.md` > accepted ADRs
  (`docs/decisions/`) > this file > skills (`.agents/skills/`).
- What is next: `docs/execution/current-plan.md`, top section. What landed: merged
  pull requests and `git log`. What is open: `gh pr list`.
- **Pre-tenant mode is in force**
  ([ADR-0066](docs/decisions/ADR-0066-pre-tenant-development-re-baselines-the-release-lineage.md))
  until `docs/execution/rulings/first-tenant.md` exists: a storage change the
  planner refuses is a re-baseline (`git-workflow`), not a transition. Gates that
  are lighter meanwhile: [build-mode.md](docs/execution/build-mode.md).

## 2. Proportion

Spend effort where a mistake would be silent. Build the smallest true slice, then
widen it. Prefer a generic block any owner-built record can use over a screen or
rule for one industry. Add no process that does not catch a defect.

## 3. Who does what

- **The unit is a vertical**: one user-visible capability end to end, on one
  branch, by one BUILD agent that owns everything inside it, including tests, pins,
  manifests, its record and the small edits its gates demand elsewhere.
- **Parallelism is by dependency.** Verticals that both enter the posting kernel
  or both change the same feature's code run one after the other. Everything else
  runs in parallel. Migration, rung and shard numbers are provisional and are
  renumbered at merge.
- **The orchestrator** charters verticals, launches lanes and reviewers, rules on
  stops, joins finished branches and keeps the plan honest.
- **The owner** tests when they choose and is never a review step. The orchestrator
  queues a pull request itself once it is green and any owed review has accepted it.
- **Decide and continue.** Choose the sensible option, note it in one line in the
  record, and go on. A BUILD agent stops and reports to the orchestrator only for:
  (a) a one-way door: a canonical language version, a ruling on money, time or
  identity, anything that survives a lineage reset; (b) a collision with a parallel
  vertical; (c) a red it cannot make green honestly; (d) a product-visible choice
  the plan does not settle.
- The orchestrator settles a stop with the recommended option and reports it.
  Only these wait for the owner: tax treatment, who may access what, credentials,
  security settings, installing software, and posting or sending without a person's
  yes.

## 4. Review

- **Critical set.** The git pathspecs below, plus RLS and grant SQL anywhere,
  including SQL embedded in executable files. CI reads this block.

<!-- critical-pathspecs -->
`packages/postgres-provider/src/inventory-posting-service.ts`
`packages/postgres-provider/src/stock-serializer.ts`
`packages/postgres-provider/src/module-storage-materializer.ts`
`packages/platform-runtime/src/release-activation.ts`
`packages/postgres-provider/src/release-verification-service.ts`
`packages/platform-runtime/src/trust/**`
`db/migrations/**`
`test/architecture/first-party-names.baseline.json`
`test/architecture/first-party-names.policy.json`
`test/architecture/engines.manifest.json`
<!-- end-critical-pathspecs -->

- **Critical work is reviewed before it merges**, by a fresh agent that did not
  write it. So is any change to money totals, bookings, permissions or company
  boundaries, signing, or `.github/`. Everything else merges on green CI.
- **The question is silent harm**: a wrong quantity or amount, a lost or repeated
  posting, a crossed tenant or company boundary, a wider grant, a missing audit
  row, a release passed that should be refused. Such a defect is fixed with a test.
  A failure that announces itself is filed in one line.
- Before the first tenant, everything on `main` in the Critical set that no review
  has read is read. Mechanics: `review-tiers`.

## 5. Gates

- **CI green is the acceptance gate.** Work lands through a pull request from
  `packet/<ID>` and the merge queue, which runs full CI on the merged result. Never
  push `main`, bypass the ruleset or use `--admin`.
  [How CI selects tests, runs controls and makes snapshots](docs/execution/evidence-on-demand.md).
- Locally run format, lint, typecheck and the tests you touch; CI runs the rest.
- **Expected-red controls are for five areas only**: money, stock and bookings,
  permissions, company separation, and signing. There, one per claim that a silent
  harm cannot happen. Everywhere else a test is enough: write no control.
- **An older control that no longer fits the code**: inside the five areas, repair
  it. Outside them, delete the entry and name it in the record; the test stays.
- Otherwise never weaken or delete a test, control, threshold or limit to get to
  green.
- A gate observes the fact it asserts, never a proxy. Elapsed time uses a monotonic
  source and tests inject the clock (WSL2 steps its wall clock back under load).
- No hard-delete path for business data. No secrets in source, fixtures or prompts.
- **After merging `origin/main`**, take main's side of each conflicted derived file
  (`package.json` test lists, hygiene inventory, `reachability-producers.ts`,
  `CLASSIFIED`, `expectedTableCount`; keep both sides of the manifest's `tables`),
  run `node scripts/regen-shared.mjs --after-merge origin/main`, and commit. It
  renumbers migrations and rungs, regenerates, and refuses a dropped path or a
  lowered count. Regenerate the two schema snapshots when a migration changed.
- Keep deployed code at or above the newest patch-parser and surface-reader floors
  any tenant has used.

## 6. Records

- A packet record is `docs/execution/packets/<ID>.md`, at most 80 lines, in the
  template in `mission-cadence`. State what is red or not verified.
- The ledger and the review log are closed: add no rows. The record names its
  reviewer's verdict and SHA; the pull request holds the rest. A finding that blocks
  nothing is one line in the record's *Filed*.
- Doctrine describes what is done now. When a ruling changes a rule, replace the
  rule here in the same change; git keeps the old text. Name no model here.

## 7. Working copies

A lane works in its own worktree or clone and stages files by explicit path. Never
`git add -A` or a bare `git stash`: the stash and the shared checkout hold other
lanes' work. Mechanics: `git-workflow`.

## 8. Skills

| Skill | Read it when |
|---|---|
| `mission-cadence` | chartering a vertical or writing a packet record |
| `git-workflow` | merging, re-baselining, using worktrees or the stash |
| `review-tiers` | writing or judging a review |
| `ux-grammar` | touching any screen, component or navigation |
| `salvage-admission` | bringing anything over from `/home/rvham/2rain_erp` (read-only) |
| `program-review` | a stage boundary, to decide on a whole-app review |
| `capture-learnings` | a confirmed lesson should outlive the packet |
