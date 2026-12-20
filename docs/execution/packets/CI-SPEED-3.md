# CI-SPEED-3 — a PR whose newest commits change only packet records reuses the green full run of its previous head

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CI-SPEED-3` from `origin/claude/batch-247` `21f7f0947`. Critical: `.github/` (the merge gate's select job). No migration, no permission or grant change (the select job already holds `contents: read` + `actions: read`). **The owner decides whether this lands; it is not approved.**
CI tier: pending full

## Start (what exists, what is missing, the slice)

- Exists: `.github/scripts/main-push-reuse.mjs` reuses an exact-SHA full run for a push to main only (`decideReuse`, `lookupReuse`); `ci-selection.mjs` `docsOnly` checks raw modes.
- Missing: on a pull request, the commit that writes the run address into the record (`CI tier: full <url>`) starts another 35-60 minute full run of code that already passed.
- Slice: `.github/scripts/pr-records-reuse.mjs` (new), sharing `readAttemptJobs`, `repositoryGet`, `reuseOutputs` with `main-push-reuse.mjs` (moved there, behaviour unchanged); one `records_reuse` step in the `select` job.
- Follow-ups (not built): compare the tested merge tree with a local `git merge-tree` of base+P; re-measure how often reuse fires after a week.

## For the owner, in plain words

- **No longer repeated:** when the only new commits on a PR are edits or additions of `docs/execution/packets/<name>.md`, the PostgreSQL, browser, performance, observability and language-coverage jobs are not run again. The run summary names the earlier run that already passed them.
- **Still runs on the new head:** quality (record tier line, format, regen check, build), unit, node suites, architecture (record-claim fidelity, preflight, ci-tiers) and the security scans. The merge queue still runs everything on the exact commit that becomes main; nothing here touches the queue, main pushes, forks or a requested full run.
- **Worst case:** a future full-only test starts reading packet records in a way the guard test does not recognise, so a PR shows green without that test seeing the new record. The merge queue then runs it and refuses the merge: one wasted queue slot, never a bad merge.

## Claims (all seven must hold; any doubt or error = normal full run)

1. Event: `pull_request` from this repository with a promoted full plan; never `merge_group`, a queue ref, main, a dispatch, a fork or `tier=full` (`eligibleEvent`).
2. Earlier head P is an ancestor of H; no merge commit in P..H; every commit and the P..H endpoint diff only add or modify regular (100644) `docs/execution/packets/*.md` (`candidateHeads`, `recordsOnly`, `recordsOnlyRange`; rename, delete, symlink, 100755, nested, other paths refused).
3. Same base SHA: the source run's merge commit (read from the API) has parents exactly `[pr.base.sha, P]`; the run's head is P or the base and used the same `ci.yml` blob as this run.
4. The source is a completed, successful `workflow_dispatch` titled `CI full · M_prev` whose `Executed-file reachability (full M_prev)` job succeeded and whose every job succeeded except promotion and the fail-fast canceller. A run that reused skips the full-only jobs, so it can never be a source; a chain walks back to the real run. A red or cancelled full run of the same head is not outvoted.
5. Reuse only downgrades to `tier=quick, files=[], promote=false` (shared `reuseOutputs`); the record readers' jobs keep `if: promote == 'false'`.
6. Guard test: no file a full-only job runs (or imports) reads `docs/execution/packets`; the three record readers are named.
7. Any lookup error, unreadable merge commit or checkout mismatch returns "run normally"; the summary names the reused run.

## Decisions

- Candidates come from walking H's single-parent records-only history, not `event.before`: a force-pushed old head is simply not on the walk.
- `main-push-reuse.mjs` gained exports only; `matchesFullRun`/`decideReuse` lines are byte-identical (MERGE-QUEUE-1 controls re-run red).
- `main-push.test.ts` wiring regex now names `steps.records_reuse` in the tier expression (same assertion, new expression).

## Controls (`test/evidence/CI-SPEED-3.expected-red.json`, all 8 MUTATION_RED in lane)

- `ci-speed-3-same-repository` -> 1; `ci-speed-3-regular-records` -> 2; `ci-speed-3-same-base` -> 3; `ci-speed-3-full-reachability`, `ci-speed-3-no-partial-source` -> 4; `ci-speed-3-record-readers-run` -> 5; `ci-speed-3-guard-full-only-readers` -> 6; `ci-speed-3-error-runs-normally` -> 7.

## Gates (Node 22.22.2, sandbox)

- `test/architecture/pr-records-reuse.test.ts` 10/10, `main-push.test.ts` 6/6; expected-red `--run` 8/8 CI-SPEED-3 + 2/2 MERGE-QUEUE-1 reuse controls; validator OK (392 manifests).
- typecheck clean; eslint + prettier clean on touched files; `regen-shared --check` current.
- All `test/architecture/*.test.ts` + the two integration ci.yml contracts: 397/405. The 8 red: 4 Docker leak-guard tests (no Docker here), 3 lock-lease/matrix-lock tests (red at the base too), and ADR-0011 enumeration (passes alone, and `preflight.test.ts` 11/11 alone; it ran after I killed the hung Docker test).
- Not run: no hosted workflow (none dispatched, per brief); the real GitHub API shape is from documentation and recorded answers only.

## Test it yourself

1. `node --import tsx --test test/architecture/pr-records-reuse.test.ts` — 10 pass: reuse, chain, base-dispatched source; then fork/queue/main, rename/delete/symlink/executable, moved base/force-push/merge commit, spoofed title/other ci.yml, cancelled/partial/reused source, lookup errors all refuse.
2. `bash scripts/check-expected-red.sh --run ci-speed-3-same-base` — `MUTATION_RED`, then restored.
3. On a real PR: push a code commit, wait for full green, push a record-only commit. The new run's "Select" summary says "Records-only change since ... already succeeded in run N"; PostgreSQL jobs show skipped; quality still runs.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-SPEED-3","base":"21f7f094748a7275701a757a0b00bd3758e2d094","head":"818e0f6f0a4c6ec758fa96b652fa03d3c0f27edf","changedPaths":[".github/scripts/main-push-reuse.mjs",".github/scripts/pr-records-reuse.mjs",".github/workflows/ci.yml","docs/execution/packets/CI-SPEED-3.md","test/architecture/main-push.test.ts","test/architecture/pr-records-reuse.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/CI-SPEED-3.expected-red.json"],"symbols":[{"path":".github/scripts/pr-records-reuse.mjs","name":"lookupPrReuse"}]}
```
