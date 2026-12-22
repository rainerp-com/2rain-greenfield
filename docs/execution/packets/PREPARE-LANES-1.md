# PREPARE-LANES-1: a shorter wait between "Send for review" and "Ready"

Status: PARTIAL (slice 1, the clock, is here; slice 2, the lanes, is built but left off this branch by the 1.5 times ruling; final gates are listed below)
CI tier: pending full
Base: `52909e757`, that is `packet/BATCH-251L` `cacd284d7` with `packet/GO-LIVE-WAIT-1` merged in. No migration, permission or grant here.
Slice 2: `claude/wip-PREPARE-LANES-1`. It is ahead of this branch, so merging it brings the lanes in whole.

## Start (what exists, what is missing, the slice)
- Exists: one preparation takes 42-45 s, all scenarios one at a time in the company's own environment (`release-verification-service.ts`, `verification-cleanup-order.ts`).
- Missing: no log says where the seconds go; the evidence sent one statement per result.
- Slice 1 (here): one line of times per preparation; evidence rows in batches of 500.
- Slice 2 (wip branch): the same scenarios split over three environments of the same tenant.
- Not built: slice 3 (carry over results; waits for the owner) and slice 4 (one process per lane).

## Measured (sandbox numbers, 4 cores, nothing else running)
One database with the four purchase designs live, then the same kind of design prepared again and again, lanes alternating. 683 scenarios, 2,400 test records.
| | One lane | Three lanes | Faster |
|---|---|---|---|
| Whole preparation, s | 43.3, 41.7, 45.4 | 31.7, 29.0, 32.9 | **1.4 times** |
| Scenarios, slowest lane, s | 26.9, 25.2, 27.5 | 13.5, 10.9, 12.6 | **2.1 times** |
| Clean-up, slowest lane, s | 11.5, 11.6, 12.9 | 11.3, 11.4, 13.4 | same |

The first run with lanes (30.8 s) opened the areas and is left out. No deadlock retries. Records created equal records archived in every lane.
**Decision for the orchestrator:** the design's own target for slice 2 (scenarios at most 15 s where they were 26) is met; the ruling says "under 1.5 times, leave it off" without naming which gain. I took the whole wait, the stricter reading. If the scenarios were meant, merge the wip branch.

## Slice 2, as built on the wip branch
- Migration 0223 (provisional: numbers must follow on, and batch 252 uses 0223-0226): `platform.environments.checks_environment_id`; triggers refuse a live release, an admission, a role, a grant or a member in a marked environment; `workflow_environment_ids()` leaves them out. No grant to anyone.
- `verification-lanes.ts`: the closed list, the split, stop on the first failure. `verification-areas.ts`: two areas, made on first use by the publishing login, locked and staged. Each lane has its own context, interpreter, executor, leftovers and clean-up. Evidence is stored after every lane is clean and names the lanes.
- Only the staff worker's path uses lanes. Start-up and the in-process service check in one lane, as before.
- Same 591 scenarios and fingerprints in one lane and in three. Three planted faults (a unique key without its index, a hidden value made searchable, a link whose archive guard sees nothing) are refused by the same code either way. A worker killed inside an area is recovered on the next pass.
- Database functions that bypass row security without naming the environment: 64 found by a text search of all migrations. By name they belong to engine actions, sign-in, inbox, analysis or tenant-wide settings, which stay home; I did not trace each call.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- `tsc` 0 errors, eslint, prettier and `regen-shared --check` clean on both branches; expected-red validate OK (4881 entries here, 4891 on wip).
- Unit: `preparation-clock` 2/2; wip `verification-lanes` 7/7.
- PostgreSQL, this branch: `verification-cleanup-order` 2/2. RUNNING: `staff-review-recovery`, `staff-worker-wake`, `releases`, `release-approval`.
- PostgreSQL, wip: `verification-lanes` 1/1, `verification-lanes-faults` 1/1 (both new), `staff-review-recovery` 1/1, `staff-review-requests` 1/1, `releases` 30/30, `tenant-isolation` 2/2. RUNNING: `staff-storage-refusal`, `migrations`.
- Architecture (hygiene, live targets, tenant completeness, write fence): 41 of 42 on both; the red one (`matrix lock and legacy-process waits`) fails the same on BATCH-251L here.

## Controls (wip branch, `PREPARE-LANES-1.expected-red.json`)
Red and restored: `closed-list-stays-home`, `coupled-release-stays-whole`, `first-failure-stops-lanes`, `area-uses-its-own-context`.
RUNNING: `evidence-waits-for-areas`, `area-cleans-up`, `area-leftovers-cleared`, `worker-skips-areas`, `area-never-live`, `area-has-no-members`, and the two re-pointed ones of `PUBLISH-SPEED-3-CLEANUP` (`publish-speed-3-left-live-refused` here and on wip, `publish-speed-3-evidence-after-cleanup` on wip).

## Not verified
- Full CI and hosted-runner times; the large combined business (about 1,200 scenarios); the clicked journey with its last checks (no test record in any list, nothing new on Customize or Decisions).
- Database size: 548 MB at the end of the measurement (four designs, seven preparations). The staff tests use the 1 GB volume.

## Owner may change
- Every scenario still runs once.
- Under 1.5 times faster, slice 2 stays off the branch.

## Test it yourself
1. Install PostgreSQL as the lane brief says; set `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`.
2. Run the staff worker, send any design for review and look for `ERP_PREPARATION_TIMES` in its log: whole time, steps, scenarios per kind and clean-up, in milliseconds.
3. On the wip branch: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/verification-lanes.test.ts` (3 minutes) prints the times of one lane and of three.

## Decisions
- The areas' locks are taken where lanes start, not in `withReleaseScopeLock`, so drafting in the ERP is untouched.
- An area looks for leftovers of the designs the company's environment has no evidence for, so its list does not grow.
- Lanes were taken off with a revert commit, because history is never rewritten.
- `PUBLISH-SPEED-3-CLEANUP` controls whose code moved were re-pointed; their claims are unchanged.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PREPARE-LANES-1", "base": "52909e75789f07a1780fd814db537f88e420a01e", "head": "4baad645006714c3a1da7bd18f595c884f0c0989", "changedPaths": ["apps/api/src/staff-main.ts", "package.json", "packages/postgres-provider/package.json", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/preparation-clock.ts", "packages/postgres-provider/src/release-verification-service.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json", "test/helpers/reachability-producers.ts", "test/unit/preparation-clock.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/preparation-clock.ts", "name": "timedPreparation"}, {"path": "packages/postgres-provider/src/preparation-clock.ts", "name": "PreparationClock"}]}
```
