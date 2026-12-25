# BATCH-248 — integration batch 248

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/BATCH-248` from `packet/BATCH-247` (`80fd6713b`). No migration of its own (0207-0209 arrive from 248A/248B, no duplicate numbers); no grant or permission added or widened; no workflow dispatched.

## What is in it (one merge commit each, in this order)
1. `packet/CI-SPEED-2` at `0f96a3bbd` (accepted): clean merge, no conflict (`35b8b6360`).
2. `packet/BATCH-248A` at `e1297c042` (`0695a2218`): CI-SPEED-2's recipe.
3. `packet/BATCH-248B` at `0e2588a7d` (`2f632222c`): the recipe with review M1. 248B already contains 248A's tip. Its later tip `7b7e30a63` (one test file) merged clean in `a74080d41`.

## Hand-merged (everything else merged by git)
- 248A and 248B: `ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test-lock-observability.test.ts`, `reachability-producers.ts`, `repository-hygiene.test.ts` keep this side; `pack-postgres-shards` then `regen-shared` write every list (248A's three unit files and 248B's tests are listed by regen, not lost).
- 248B, M1: `CI-EVIDENCE-ATTEMPT-1` and `CI-EVIDENCE-DOWNLOADS-1` keep this side (247's `reachability-*[d]-` spelling, the one in the kept ci.yml). `STAFF-APPROVAL-MERGE-1.md` did not conflict (248B had merged 248A).
- 248B: its edit of the split `staff-published-assignment.test.ts` (SOLE-OWNER-APPROVAL-1's sole-owner block and `anotherApprover` import) applied to part 3; both hunks landed; the original stays deleted.
- Shards: 248A 165-168 -> 157-160, 248B 169-170 -> 161-162; module-storage-retired-generation 135 -> 61, then 77 (L1).
- Union proof (`scripts/dev/merge-test-union.mjs`, per merge): 248A 388 files / 892 names, 248B 390 / 895; 0 missing, 0 extra, 0 doubled; 162 shards 1..162, each tagged file in one shard; ci.yml, package scripts, both aggregates and run-matrix.sh the same set.

## Review of CI-SPEED-2: what was done
- M1: applied in the 248B merge (above).
- L1: `prepared-world-template` 200 -> 350 s, `document-templates` 307 -> 340 s (sandbox 221 s with the smoke run, x ~1.7 hosted). The packer moved `line-stock-hold` 136 -> 148 and `module-storage-retired-generation` 61 -> 77: shard 61 = 340 + 30 build = 370 s, 136 = 350 s.
- L2: the smoke skips only when `CI` is unset; under CI a missing build fails it by name. A unit test holds every `BUILD_GENERAL_FILES` file to that.
- L3: the fingerprint adds relation owners, policy `permissive`, `pg_rules`, `pg_event_trigger` (with owner).
- L4: the first-world test also reads `pg_database`: no `prepared_%` after the first world, one after the second, still one after the third (placed after the flags, so CI-SPEED-2's control keeps its message).
- L5: the packer refuses an unknown argument, a repeated one and `--seconds` without a path (exit 2); a single measured run (or two) may only raise an estimate, lowering needs the median of three or more (`RUNS_TO_LOWER`); documented in `evidence-on-demand.md`.
- Left: L6 (a gap retags every shard above it), L7 (record details of CI-SPEED-2).

## Checked on the result
- `plan.predecessors[group] !== 0` in `archiveInDependencyOrder` (`verification-cleanup-order.ts`); control `publish-speed-3-started-once` names it once (validate OK).
- Fixed-asset rows in `capability-inserts.ts` (`fixed_assets`, `ledger_fixed_asset_accounts/_register/_run/_dispose`).
- `withOrderEntryFixture` passes `{ ...LINEAGE_INSTALL_VOLUME, ...postgresOptions }` to every caller (72 call sites); no caller passes a smaller size.
- 248A's reds `staff-owner-activation` and `staff-supplier-confirm-negatives`: green here (below).
- Found red on 248A's and 248B's own tips: LEARN-1's button inventory (`learn-tour.test.ts`) missed STAFF-APPROVAL-MERGE-1's "Withdraw" button; listed, noted as a data-changing command owed an anchor.

## Records that came in uncited, now "CI tier: pending full"
BATCH-248A, BATCH-248B, CI-SPEED-1, CI-SPEED-2, CODE-SCAN-CLEAN-1 (added), HARDEN-1, OWNER-SEAT-3, POSTED-FREEZE-1, SOLE-OWNER-APPROVAL-1, STAFF-APPROVAL-MERGE-1 (added), STAFF-DRAFTS-1 (added), STAFF-DRAFTS-DESIGN-1 (was "pending quick"), STORAGE-RETIRE-1 (added), UI-GAPS-1. OWNER-SEAT-2 already cites run 50594610357.

## Controls (test/evidence/BATCH-248.expected-red.json; 3/3 MUTATION_RED and restored, sandbox)
`batch-248-smoke-skips-only-outside-ci`, `batch-248-packer-unknown-argument`, `batch-248-one-run-never-lowers` (unit). CI-SPEED-2's six re-run here after L3/L4: 6/6 MUTATION_RED and restored.

## Gates on `a74080d41` (sandbox; Node 22.22.2, the pin; the commit after it is this record only)
- typecheck, `pnpm lint`, `pnpm format` (whole tree): exit 0. `regen-shared --check` current; `pack-postgres-shards --check` 0 moves (162 shards); expected-red validate OK (4545 entries, 402 manifests); union proof as above.
- Whole unit suite (`pnpm test:unit`): compile-perf 5/5, core 2692/2692, walkthroughs 477/477.
- `pnpm test:compiler` 235 pass, 1 skipped; `pnpm test:integration` 466 pass, 1 skipped (both on `134f8a23f`; since then only a PostgreSQL test file and this record changed).
- test/architecture (all of it): 390/396. The 6 reds are sandbox-only and red on base `80fd6713b` too (same 6, run there): 3 container-guard tests (`docker ps` fails, no Docker), 1 lock-deadline test (same guard), 2 "cannot record its lease" tests (root can write the read-only lease file).
- PostgreSQL (PostgreSQL 16, fake-docker): prepared-world-template 7/7 (185 s), document-templates 10/10 with 0 skipped after `pnpm build` (221 s), staff-published-assignment-part-3 1/1 (400 s), staff-owner-activation 1/1 (96 s), staff-supplier-confirm-negatives 1/1 (157 s), staff-second-approver 1/1 (289 s; 248B's late commit).

## First full PR run (50622630170): red, and what each red was
127 jobs green, 10 red, 59 cancelled by the run's own stop after ten reds. The head that adds this section runs in full again.
- Product defect, fixed: the decisions page asks for `/receipt` by itself 35 s and 95 s after each confirmation (OWNER-SEAT-3) and spent the 30 per 15 minutes a person decides with, so an owner approving a few designs was refused (shards 2, 10, 64). Receipts now have an allowance of their own, same size. Control `batch-248-receipts-own-allowance`, red and restored on GitHub (50623780968, with `builder-pending-competing`); from-blank sale and purchase and staff-approver-raise green there (50623776989).
- Tests behind the product, updated: the stock review names records, not ids (UI-GAPS-1; shards 60, 87, 89); a posted receipt line's edit is refused as `MODULE_POSTED_VALUE_FROZEN` (POSTED-FREEZE-1), not by the older precondition.
- `db/schema.snapshot.json`: only the order of the two `attest_booking_approval` overloads (the lane's locale); regenerated with the pinned image, `check:schema` PASS, 209 migrations (shards 1, 5, 82). Quality: trailing blanks in two documents.

## Second full PR run (50626026152, the run cited above): 190 jobs green, two tests red, the unit job timed out
- The unit job ran out of its 25 minutes on a slow runner (build 42 s against 24 s; the same job took 16 minutes, all green, in 50622630170); no limit is raised. The reachability and gate jobs were red by these three.
- `staff-signin` counts the staff tables: 16 -> 18 (`staff_customize_review_requests`, `staff_worker_evidence_witness`); their TRUNCATE refusals are asserted.
- `module-storage-retired-generation`, five contenders at once: one gave the storage lock up after about 250 ms, as `MODULE_STORAGE_MIGRATION_LOCK` declares, and the test expected none to. A contender now asks again (at most five times); each must still be accepted and any other refusal is final. The lock rule is unchanged.

## Third full PR run (50629258740, superseded): one red, a race in the test
- `from-blank-sale`: "the patch was not prepared for review". The journey also runs the deployment's own worker process; the request's NOTIFY wakes it, so either worker may claim the request. The test's own pass then claims nothing, and it looked before the other had answered (read in the code; the run's log has no worker failure line). `staff-browser-fixture.ts` now waits, at most four minutes, while another worker holds the claim, and the message names the request's status. Test helpers only.

## To run on GitHub
The full PR run. Specifically: shard 61 (document-templates' production smoke after the build step, first time with L2), 136 (prepared-world-template), 148, 77, 157-162 (248A/248B files), the three staff files above, and every control manifest (expected-red validate).

## Not proven
- Hosted timings: every estimate, including L1's two; the packer's layout is only as true as the tags.
- L3's four new fingerprint lines have no control of their own (each is a catalog line beside controlled ones).
- PostgreSQL files the merges did not touch by hand were not run here; 248A/248B's own lanes ran theirs.

## Test it yourself
1. `node scripts/pack-postgres-shards.mjs --chekc`: refused with exit 2, no file changes (`git status` clean).
2. `node scripts/pack-postgres-shards.mjs --check`: 0 moves on 162 shards.
3. PostgreSQL as in the brief, then `pnpm build` and `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/document-templates.test.ts`: 10 pass, 0 skipped. Delete `dist/` and run with `CI=1`: the smoke fails, naming the missing build.

## Decisions (one line each)
- L1 estimates are scaled from sandbox runs (ratio ~0.58 seen by CI-SPEED-2), not hosted measurements; replace after the first full run.
- L5 lowers only on three or more runs (median), raises on one: a slow single run is safe, a fast one is not.
- The Withdraw button is listed rather than anchored: anchoring is product work outside an integration.
