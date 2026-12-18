# BATCH-244 cloud integration status

Updated: 2026-12-18 15:32 UTC

## Branches
- claude/batch-244 (origin): **3f4993c00a6a3ef17ccc305193258bd8418f43dc** = verified batch 243 (91f9c241b) merged into e03337a4a (helper's 1c31414e1 + 7 fix commits below). Plain fast-forward push.
- claude/batch-243: 91f9c241b, FIX-243 DONE: full CI #3 https://github.com/rainerp-com/2rain-greenfield/actions/runs/50320099019 success. Merged.
- the merge (shard 132 wired; compile-perf-combined -> walkthroughs; regen --after-merge: nothing to renumber; regen --check current; typecheck 0; eslint clean; wiring tests 102/103 with 1 needing Docker). Leftover backup branch claude/batch-244-merge-wip (= 3f4993c00); the session's delete was refused (403). Safe to delete.

## Scope
- Seven lanes merged by the helper. RATED-SOURCES-1 (82c2775c1) NOT merged, per orchestrator correction (coverage walker OOM; COVERAGE-RECURSION-1 owns the fix). Checked: 82c2775c1 is not an ancestor of the head.

## Root causes found and fixed (commits on claude/batch-244)
1. 53eea2b80 compile-perf-combined "71-record-type" counts pin was stale: batch 244's base gained 3 intercompany operations+permissions (INTERCOMPANY-2) and 2 inventory queries; chain applies to 373/323/424 (was 370/321/421). Red on 1c31414e1 in a full-file run; helper missed it. Re-derived from the applied package.
2. 9e12e7a3b The FIXED-ASSETS-1 merge (ee4aa28) dropped the lane's PINNED_UNCLASSIFIED row 'fa-cost-line-company' -> expected-red-live-target red. Restored (migration 0191). 13/13.
3. 43007deed (2 commits) UPGRADE-1 control upgrade-replayed-as-separate-drafts: re-run reproduced the helper's failure on a quiet machine, so it was NOT laptop load. Real cause: the kill named a test title renamed on main in 5df9c9c8d (2026-11-19) ("field and layout" -> "field, layout and metric"), and that commit's third patch makes the mutation fail with "3 !== 1", not "2 !== 1". Same test, mutation, assertion (replay.steps.length === 1). Now: MUTATION_RED killed, restored passing, expected-red OK.

4. 7493bd9da AI-COVERAGE.md lacked rows for JP-2's bookkeeping_income_statement / bookkeeping_balance_sheet queries -> ai-coverage-reachability red in unit core. Rows added like their siblings (get, discoverable). 4/4.
5. e3cff703a combined-business-compose (batch 243's test) pins base->composed operations 176->463; batch 244's base adds 3 -> 179->466. Red in walkthroughs; 5/5 after.

6. e03337a4a reversibility-census pins 176 operations / 33 none/outward; INTERCOMPANY-2's 3 capability operations take none/outward -> 179 / 36. 12/12.

Environment note: the sandbox Node is 22.23.5; the repo pins 22.22.2. Three billing "byte for byte" digests (billing-booking-possession, billing-rules x2) and determinism's version check fail under 22.23.5, also on 71f535e13; under a downloaded Node 22.22.2 they pass. Later runs use 22.22.2.

## Runs
- Hosted preflight 1c31414e1: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50308104829 — success
- Hosted preflight 53eea2b80: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50311985648 — success
- Hosted preflight 9e12e7a3b: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50313120392 — success
- Hosted preflight 43007deed: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50313635283 — success
- Hosted preflight e3cff703a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50319556585 — success
- Hosted preflight e03337a4a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50321715076 — success
- Hosted preflight 3f4993c00: dispatched
- Schema snapshots (evidence mode=snapshots) on e03337a4a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50322452153 — in progress (cross-check; batch 243 adds no migration)
- **Full CI #1 on claude/batch-244 @ 3f4993c00: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50326323898 — IN PROGRESS**

## Verified locally (cloud sandbox, 4 cores / 15 GB)
- typecheck (5120 MB heap) exit 0; regen-shared --check current; prettier + eslint on all changed files clean
- PostgreSQL, all 10 files the lanes added/touched, serial: builtin-links 4/4 (242 s), fixed-assets 22/22, ledger-intercompany-gateway 7/7, ledger-intercompany 11/11, ledger-record-profitability 7/7, ledger-statements 4/4, line-pricing-posting 2/2 (225 s), open-item-line-cost-object 4/4, staff-owner-activation-recovery 1/1 (282 s), staff-owner-activation 1/1
- unit: the 20 touched files (+ai-builder-parity) 480/482, the only red is fix 1 above; cold compile subtests passed here (61 s, within 90 s)
- architecture suite: 370/378. Red: #89 (fixed, fix 2); #73-75, #259 need a real Docker daemon (sandbox has fake-docker; "docker ps failed"); #324, #336 rely on chmod 0500 which root ignores; #280 needed history missing from the shallow clone (after unshallow: surface-grammar-conformance 28/28). None of those files is touched by the batch.
- check-expected-red static: OK (3988 entries); --self-test OK (38 controls)

- full unit core on the trial merge: 2404 ok, 1 red = fix 4 (766 s local). Walkthroughs (with compile-perf-combined moved in): 13 tests, 1 red = fix 5 (386 s local). New batch-244 core files add ~17 s; moving compile-perf-combined takes ~225 s out of core.

- node suites on e03337a4a (Node 22.22.2): build ok, test:compiler 235/235, test:integration 453/453, test:agent ok, test:contracts ok; preflight language coverage: nothing to commit (check:language-coverage proper needs green suite evidence; CI runs it)

## Not verified
- Full CI; anything with real Docker

## Plan once batch 243 is verified
- merge it, take its side of shard lists, wire batch-244's shard as 132 (trial merge done once on 8e7590bac: clean), regen --after-merge
- move compile-perf-combined (~225 s) from unit core to unit walkthroughs (core took 16:47 of 25 min on batch-243's run; walkthroughs 4:50 of 30), as FIX-243 did for its slow files
- preflight, then full CI on claude/batch-244
