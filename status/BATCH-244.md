# BATCH-244 cloud integration status

Updated: 2026-12-18 14:35 UTC

## Branches
- claude/batch-244 (origin): 1c31414e10c55500f863af6739956f5deb5c2dca (helper's head, not moved yet)
- local, NOT pushed: ebed7f0 = merge of batch-243 8e7590bac into 1c31414e1, batch-244 shard 122 -> 132. Held until FIX-243 says verified.
- claude/batch-243 (watched): moved 71f535e13 -> 8e7590bac. Its full CI 50308308010 has a red: shard 124 (combined-business-publish-6, `assert.ok(added.length > 0)` in combined-business-world.ts:171). FIX-243's problem; waiting.

## Scope
- Seven lanes merged by the helper. RATED-SOURCES-1 (82c2775c1) NOT merged, per orchestrator correction (coverage walker OOM; COVERAGE-RECURSION-1 owns the fix). Checked: 82c2775c1 is not an ancestor of the head.

## Runs
- Hosted preflight on 1c31414e1: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50308104829 — **success**

## Verified locally (cloud sandbox, 4 cores / 15 GB)
- 1c31414e1: typecheck (5120 MB heap) exit 0; regen-shared --check current; prettier + eslint on all 138 changed files clean
- PostgreSQL (1c31414e1, serial): builtin-links 4/4 (242 s), fixed-assets 22/22, ledger-intercompany-gateway 7/7, ledger-intercompany 11/11, ledger-record-profitability 7/7, ledger-statements 4/4, line-pricing-posting 2/2; remaining 3 running
- trial merge ebed7f0: conflicts only in shard lists (ci.yml, run-matrix.sh, package.json, producers, lock test); took batch-243's side, added shard 132; regen --after-merge 8e7590bac: nothing to renumber; every unit file listed exactly once, batch-243's walkthrough moves kept

## Under investigation
- compile-perf-combined subtest "71-record-type" counts failed once in a 20-file concurrent unit run on ebed7f0 (ops/queries/perms 373/323/424 vs 370/321/421); passes alone on both 1c31414e1 and ebed7f0. Rerunning the whole file alone.

## Remaining
- architecture suite, UPGRADE-1 expected-red rerun, remaining PG files
- merge fixed batch-243 once FIX-243 verified; full CI after that
