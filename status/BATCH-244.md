# BATCH-244 cloud integration status

Updated: 2026-12-18 14:05 UTC

## Branches
- claude/batch-244: 1c31414e10c55500f863af6739956f5deb5c2dca (helper's head, not moved yet)
- claude/batch-243 (watched): moved 71f535e13 -> 8e7590bac; FIX-243 status: preflight green, full CI 50308308010 IN PROGRESS (not yet verified) -> not merged yet

## Scope
- Seven lanes merged by the helper. RATED-SOURCES-1 (82c2775c1) NOT merged, per orchestrator correction (coverage walker OOM; COVERAGE-RECURSION-1 owns the fix). Checked: 82c2775c1 is not an ancestor of the head.

## Runs
- Hosted preflight on 1c31414e1: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50308104829 — in progress

## Verified locally on 1c31414e1 (cloud sandbox, 4 cores / 15 GB)
- typecheck (NODE_OPTIONS=--max-old-space-size=5120): exit 0
- regen-shared --check: current
- prettier (--ignore-unknown) and eslint on all 138 changed files: clean

## In progress
- the 10 PostgreSQL files the lanes added/touched (serial, local)

## Remaining
- unit tests touched, architecture suite, UPGRADE-1 expected-red rerun
- merge fixed batch-243 once its full CI is green; move batch-244 shard 122 -> 132
- full CI after that
