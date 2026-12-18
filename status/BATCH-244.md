# BATCH-244 cloud integration status

## RESULT: DONE: batch 244 is green on full CI. Seven lanes kept, nothing reverted. RATED-SOURCES-1 not merged (orchestrator correction).
- Batch head: `claude/batch-244` = **4754e641923548b43cd7eea59203de34778d4ba2** (contains verified batch 243 at 91f9c241b).
- Full CI #3: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397 — **SUCCESS** (160 jobs success, 2 skipped as expected, reachability + CI gate green; unit step 23:04 of the 25 min cap: tight, but batch 243's own baseline is 21:46).
- Hosted preflight on 4754e6419: success (see Runs).
- Owed / for the orchestrator: (a) **Critical read**: OWNER-ACTIVATION-2's 0190 direct grants (verifier INSERT+SELECT, runtime SELECT on platform.staff_activation_give_ups) are now in application-grants.tsv (fix 8). (b) **Product note**: under INTERCOMPANY-2 ruling 5, the default local-demo person can no longer open Admin's guide or tour until intercompany post/reverse is granted (fixes 9, 10 adapt the tests and keep the ruling). (c) UPGRADE-1's replay control was stale on main since 5df9c9c8d (fix 3); main still carries the stale kill name. (d) Leftover branch claude/batch-244-merge-wip (= 3f4993c00) can be deleted; this session got 403. (e) A failed-jobs re-run cannot green a full run: the reachability gate needs every suite's evidence from one attempt.
- Not done (by brief): packet records, PR, enqueue.

Updated: 2026-12-18 17:05 UTC (final)

## Branches
- claude/batch-244 (origin): **4754e641923548b43cd7eea59203de34778d4ba2** = 3f4993c00 (verified batch 243 91f9c241b merged, shard 132) + fixes 7-10.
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

7. 4d1288ed5~2 line-pricing-posting (shard 102): PostgreSQL 'could not write init file': BILLING-RULES-REDO-1's Customize test peaks at 341 MB of data dir (local measure) vs the 256 MB tmpfs; now uses LINEAGE_INSTALL_VOLUME, the documented preset for lineage+successor installs ("room, not a bound"). No timeout/assertion changed.
8. 4d1288ed5~1 application-grants (shard 3): OWNER-ACTIVATION-2's 0190 grants (verifier INSERT+SELECT, runtime SELECT on platform.staff_activation_give_ups) were never in the reviewed allowlist (red on the lane too). Added with reasons, as the staff identity/activation tables are. **Grant SQL is Critical: flag for the post-merge Critical read.** staff-signin staff_ table count 13 -> 14 (same table; TRUNCATE still refused for each).
9. 4d1288ed5 learn-guide (shard 85): INTERCOMPANY-2 ruling 5 withholds intercompany post/reverse from the local demo's full role, and Admin's role lists them, so the default demo person is now refused Admin's guide (LEARN-1's invariant broke). **Decision: the IC-2 ruling stands**; the test asserts the 403, then grants the two permissions in-test (as an owner would) and runs every existing check unchanged. Product note for the orchestrator: in the local demo, the default person no longer sees Admin's guide until someone grants intercompany post/reverse; if that is unwanted, either the demo full role gets them or Admin's guide access rule changes.
10. 4754e6419 page-budget (commercial workflows): same cause in SPEED-1's tour-on step; copies the two grants from the demo manager before starting the tour. Ceilings unchanged (local 35/38 statements).

Environment note: the sandbox Node is 22.23.5; the repo pins 22.22.2. Three billing "byte for byte" digests (billing-booking-possession, billing-rules x2) and determinism's version check fail under 22.23.5, also on 71f535e13; under a downloaded Node 22.22.2 they pass. Later runs use 22.22.2.

## Runs
- Hosted preflight 1c31414e1: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50308104829 — success
- Hosted preflight 53eea2b80: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50311985648 — success
- Hosted preflight 9e12e7a3b: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50313120392 — success
- Hosted preflight 43007deed: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50313635283 — success
- Hosted preflight e3cff703a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50319556585 — success
- Hosted preflight e03337a4a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50321715076 — success
- Schema snapshots on e03337a4a: success, both snapshots IDENTICAL to committed (job notice)
- Hosted preflight 3f4993c00: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50326319287 — success
- Full CI #1 @ 3f4993c00: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50326323898 — failure: shards 3, 85, 102 and PostgreSQL commercial workflows (fixes 7-10), reachability + CI gate as consequences; everything else green (unit, walkthroughs, architecture, node suites, the other PG shards incl. 132)
- Hosted preflight 4754e6419: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50332445040 — success
- Full CI #2 @ 4754e6419: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50332449609 attempt 1 — failure: ONLY shard 114 (from-blank-sale: 'the owner could not submit the document', 403 at 374 s), plus reachability + CI gate as consequences. All other jobs green, incl. shards 3, 85, 102, commercial workflows (fixes 7-10 confirmed). from-blank-sale passed in run #1 on equivalent code and passes locally (464 s, Node 22.22.2); no batch change since run #1 touches it -> treated as flake.
- Full CI #2 attempt 2 (rerun-failed-jobs only): shard 114 **passed**; reachability then failed 'Missing reachability evidence for unit' because the gate wants every suite's evidence from the same attempt. A failed-jobs re-run cannot turn this run green; lesson recorded for future lanes.
- **Full CI #3 (last allowed dispatch) @ 4754e6419, no code change: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397 — SUCCESS** (shard 114 green: the run-#2 red was a flake)

## Verified locally (cloud sandbox, 4 cores / 15 GB)
- typecheck (5120 MB heap) exit 0; regen-shared --check current; prettier + eslint on all changed files clean
- PostgreSQL, all 10 files the lanes added/touched, serial: builtin-links 4/4 (242 s), fixed-assets 22/22, ledger-intercompany-gateway 7/7, ledger-intercompany 11/11, ledger-record-profitability 7/7, ledger-statements 4/4, line-pricing-posting 2/2 (225 s), open-item-line-cost-object 4/4, staff-owner-activation-recovery 1/1 (282 s), staff-owner-activation 1/1
- unit: the 20 touched files (+ai-builder-parity) 480/482, the only red is fix 1 above; cold compile subtests passed here (61 s, within 90 s)
- architecture suite: 370/378. Red: #89 (fixed, fix 2); #73-75, #259 need a real Docker daemon (sandbox has fake-docker; "docker ps failed"); #324, #336 rely on chmod 0500 which root ignores; #280 needed history missing from the shallow clone (after unshallow: surface-grammar-conformance 28/28). None of those files is touched by the batch.
- check-expected-red static: OK (3988 entries); --self-test OK (38 controls)

- full unit core on the trial merge: 2404 ok, 1 red = fix 4 (766 s local). Walkthroughs (with compile-perf-combined moved in): 13 tests, 1 red = fix 5 (386 s local). New batch-244 core files add ~17 s; moving compile-perf-combined takes ~225 s out of core.

- node suites on e03337a4a (Node 22.22.2): build ok, test:compiler 235/235, test:integration 453/453, test:agent ok, test:contracts ok; preflight language coverage: nothing to commit (check:language-coverage proper needs green suite evidence; CI runs it)

- Unit-core headroom: CI unit step 22:17 on run #1 vs batch 243's own green 21:46; batch 244 adds ~75 s of test time (32 new tests). The tight margin is batch 243's baseline; nothing further moved.

## Not verified
- Nothing owed for CI. Locally unreproducible only: Docker-daemon tests (sandbox), which CI ran green.
- Full CI; anything with real Docker

## Plan once batch 243 is verified
- merge it, take its side of shard lists, wire batch-244's shard as 132 (trial merge done once on 8e7590bac: clean), regen --after-merge
- move compile-perf-combined (~225 s) from unit core to unit walkthroughs (core took 16:47 of 25 min on batch-243's run; walkthroughs 4:50 of 30), as FIX-243 did for its slow files
- preflight, then full CI on claude/batch-244
