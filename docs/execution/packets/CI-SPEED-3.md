# CI-SPEED-3 — a PR whose newest commits change only packet records reuses the green full run of its previous head

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CI-SPEED-3` from `origin/claude/batch-247` `21f7f0947`, then `origin/packet/BATCH-247` `5ff507414` merged in (no rebase). Critical: `.github/` (the merge gate's select job). No migration, no permission or grant change (the select job keeps `contents: read` + `actions: read`). **The owner still decides whether this lands; it is not approved.**
CI tier: pending full

## Start (what exists, what is missing, the slice)

- Exists: `.github/scripts/main-push-reuse.mjs` reuses an exact-SHA full run for a push to main only (`decideReuse`, `lookupReuse`); `ci-selection.mjs` `docsOnly` checks raw modes.
- Missing: on a pull request, the commit that writes the run address into the record (`CI tier: full <url>`) starts another 35-60 minute full run of code that already passed.
- Slice: `.github/scripts/pr-records-reuse.mjs` (new), sharing `readAttemptJobs`, `repositoryGet`, `reuseOutputs` with `main-push-reuse.mjs` (moved there, behaviour unchanged); one `records_reuse` step in the `select` job.
- Follow-ups (not built): make `ci-selection.mjs` itself refuse a dispatched `merge_sha` whose tree is not the merge of base and head (closes the inherited dispatch hole on P itself); re-measure how often reuse fires after a week.

## For the owner, in plain words

- **No longer repeated:** when the only new commits on a PR are edits or additions of `docs/execution/packets/<name>.md`, the PostgreSQL, browser, performance, observability, language-coverage, integration and agent tests are not run again. The run summary names the earlier run that already passed them.
- **Still runs on the new head:** quality (record tier line, format, regen check, build), unit, the node suites' compiler tests (the integration and agent tests there run only on a full tier, so they are skipped too and the guard now scans them), architecture (record-claim fidelity, preflight, ci-tiers) and the security scans. The merge queue still runs everything on the exact commit that becomes main; nothing here touches the queue, main pushes, forks or a requested full run.
- **Worst case:** a future full-only test reads packet records in a way the guard does not recognise, so a PR shows green without that test seeing the new record. The merge queue then runs it and refuses the merge: one wasted queue slot, never a bad merge.

## Claims (all seven must hold; any doubt or error = normal full run)

1. Event: `pull_request` from this repository with a promoted full plan; never `merge_group`, a queue ref, main, a dispatch, a fork or `tier=full` (`eligibleEvent`).
2. Earlier head P is an ancestor of H; no merge commit in P..H; every commit and the P..H endpoint diff only add or modify regular (100644) `docs/execution/packets/*.md` (rename, delete, symlink, 100755, nested, other paths refused).
3. Same base SHA: the source merge commit has parents exactly `[pr.base.sha, P]` **and its tree equals a local `git merge-tree --write-tree <base> <P>`** (any difference or git error refuses); the run's head is P or the base and used the same `ci.yml` blob as this run.
4. The source is a completed, successful `workflow_dispatch` titled `CI full · M_prev` whose `Executed-file reachability (full M_prev)` job and every other job succeeded except promotion and the fail-fast canceller; a reused run is never a source. Every page of each dispatch listing is read (more than 10 pages refuses), so a red or cancelled full run of the same code is never outvoted.
5. Reuse only downgrades to `tier=quick, files=[], promote=false` (shared `reuseOutputs`); the record readers' jobs keep `if: promote == 'false'`.
6. Guard test: no file a full-only job runs reads `docs/execution/packets` or walks `docs/` / `docs/execution/`, and none imports a record reader (the three scripts, or any reader module in `test/unit|architecture|compiler`). `test/integration/` and `test/agent/` are scanned as full-only.
7. Any lookup error, unreadable event file, unreadable merge commit or checkout mismatch returns "run normally"; the summary names the reused run.

## Review fixes (REVISE 6aefa19be -> each item, what changed)

- F1 guard blind spot -> `test/integration/` and `test/agent/` removed from `QUICK_DIRECTORIES` (asserted scanned); new `WALKS_DOCS` pattern (`'docs'`, `'docs/execution'`, `join('docs', 'execution')`); full-only imports of quick-directory reader modules (found by scan, e.g. `record-claim-fidelity.ts`) are offenders. Controls: `guard-integration`, `guard-agent`, `guard-docs-walk`, `guard-quick-import`. Record sentence on node suites corrected.
- F2 tree not bound -> `lookupPrReuse` reads `tree.sha` and refuses unless it equals `git merge-tree --write-tree base P`; a missing tree or failing merge-tree runs normally. Test: crafted commit with parents [base, P] and the base's tree. Control: `merge-tree`.
- F3 one page -> `listed` reads every page, refuses beyond 10. Test: red run on page 2 of the base listing; 1000-run listing refuses. Control: `every-page`.
- F4 sub-checks without controls -> `same-workflow` (ci.yml blob), `run-head-bound` (new case: spoof commit with the same ci.yml), `second-parent` (new case: twin head with identical content), `not-outvoted` (kills both outvote tests).
- F5 event file -> `decide` reads the event file inside its own guard; missing or garbage file runs normally. Control: `event-file`.
- `same-base` stayed genuine: the merge-tree check also refuses a moved base whose tree changed, so the control now kills a new case (base moved by an empty commit, same tree).

## Decisions

- Candidates come from walking H's single-parent records-only history, not `event.before`: a force-pushed old head is simply not on the walk.
- `main-push-reuse.mjs` gained exports only; `matchesFullRun`/`decideReuse` lines are byte-identical.

## Controls (`test/evidence/CI-SPEED-3.expected-red.json`, all 19 MUTATION_RED in lane)

- Conditions 1-7: `same-repository`; `regular-records`; `same-base`, `merge-tree`, `same-workflow`, `run-head-bound`, `second-parent`; `full-reachability`, `no-partial-source`, `not-outvoted`, `every-page`; `record-readers-run`; `guard-full-only-readers`, `guard-integration`, `guard-agent`, `guard-docs-walk`, `guard-quick-import`; `error-runs-normally`, `event-file`.

## Gates (sandbox, Node 22.23.5; no digest tests involved)

- `pr-records-reuse.test.ts` 13/13; `main-push.test.ts` 6/6; expected-red `--run` 19/19 CI-SPEED-3; validator OK (392 manifests).
- typecheck clean; eslint + prettier clean on touched files; `regen-shared --check` current.
- `repository-hygiene.test.ts` 18/19: the red "matrix lock ... bounded deadline" is red at `5ff507414` too.
- Not run: no hosted workflow (none dispatched, per brief); the real GitHub API shape (`tree.sha`, paging) is from documentation and recorded answers only.

## Test it yourself

1. `node --import tsx --test test/architecture/pr-records-reuse.test.ts` — 13 pass: reuse, chain, base-dispatched source; every refusal case, crafted merge tree, later-page red run, unreadable event file, guard.
2. `bash scripts/check-expected-red.sh --run ci-speed-3-merge-tree` — `MUTATION_RED`, then restored.
3. On a real PR: push a code commit, wait for full green, push a record-only commit. The new run's "Select" summary says "Records-only change since ... already succeeded in run N"; PostgreSQL jobs show skipped; quality still runs.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-SPEED-3","base":"5ff5074149a2851cbf8b060ec300cbf2a155696e","head":"ba1ab4609c19106736b3824b5cd99d141e8a6026","changedPaths":[".github/scripts/main-push-reuse.mjs",".github/scripts/pr-records-reuse.mjs",".github/workflows/ci.yml","docs/execution/packets/CI-SPEED-3.md","test/architecture/main-push.test.ts","test/architecture/pr-records-reuse.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/CI-SPEED-3.expected-red.json"],"symbols":[{"path":".github/scripts/pr-records-reuse.mjs","name":"lookupPrReuse"}]}
```
