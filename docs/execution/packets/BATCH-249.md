# BATCH-249 — integration batch 249

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50675249833
Branch `packet/BATCH-249` from `packet/BATCH-248` `1ca9e937d`, 248 merged again at `402aa3e02`. Critical: publishing, posting rules, approvals, migrations 0210-0214 (from 249B/249C; none of its own). No grant or permission added or widened; no workflow dispatched.

## Merges (one merge commit each)
1. PUBLISH-RETRY-1 `c9925e920` (accepted) -> `b4faf02c2`. 2. BATCH-249A `ae48c5d8e` (accepted code head `65325f046`; later commits records only) -> `93a14798a`.
3. BATCH-249C (POSTING-RULES-3 + INTERCOMPANY-REVERSAL-ASSET-1) `4b0e8807d` -> `0d3b17184`; again `ab67cb120` (review R1-R3) -> `12dfe062d` and `2d6d7bc79` (controls) -> `f518a0555`.
4. BATCH-249B (TASKS-SURVIVE-3) `5050ee20a` -> `a58b96a50`; again `1ddb0e434` (controls) -> `a247cf82b`. 5. BATCH-248 `402aa3e02` -> `9080bcbf3`, clean.
249B and 249C both said BUILT at the first poll (12:53 UTC; start 12:44): neither was left out.

## Hand-merged
- List files (ci.yml, package.json, run-matrix.sh, reachability-producers, repository-hygiene, test-lock-observability, CLASSIFIED): batch side, then `pack-postgres-shards` + `regen-shared`. 171-176 claimed twice: verification-retry 163-168, hold-edit 169-170, 249B/249C files into gaps; 170 shards.
- Migrations: 249C's 0210-0212 kept; 249B's 0210_confirmation_grants / 0211_task_journal -> 0213 / 0214 (`renumber-migrations`; seven bare numbers and one migration comment by hand).
- Download pattern: one spelling, main's `reachability-*[n]-`, in ci.yml and both CI-EVIDENCE manifests (249A/B/C carried `*n-`).
- Comment-only conflicts (reversibility-census, combined-business-compose, compile-perf-combined, learn-tour): batch 247/248 wording, same pins.
- Re-checked every whole-file resolution with `git merge-file --ours`: it had dropped 249B's three hand-reviewed controls in expected-red-live-target (restored at 0213). Nothing else lost.
- learn-tour listed Withdraw twice (248 and 249B; tsc TS1117): once. CLASSIFIED 1486 -> 1485: 249B's oversized-Task control left the migration (`--accept-removals`, that value only).

## Owed fixes
- 249A N1: `noticeOrNothing` logs what it swallows (`contact_notice_read_failed`) and rethrows a cancelled statement (57014); unit case.
- 249A N2: stronger I3 case (`cancel-effects.test.ts`): a Visit whose lines take stock, booking limited to Contract and Dropped; under the I3 mutant the change now applies. Second kill of `batch-249a-meanings-stock-skips-booking-check`. `cancel-effects-mark-over-limit` also kills it and 249A's I3/I4 cases (undeclared before): declared.
- Download pattern spelling: above.

## Reds the merged tree showed, fixed
- TASKS-SURVIVE-1 answers another pilot's confirmation with the expired review (`OPERATION_REVIEW_EXPIRED`); three staff helpers and staff-receipt-payable expected `OPERATION_CONFIRMATION_REQUIRED` (staff-return-refund red). Updated; no-second-write and replay asserts unchanged.
- G16 guard (`g16-linked-reads-s2`): PUBLISH-RETRY-1 moved the probe's change-document read into `verification-leftovers.ts`; the guard follows it with the same claim (only the archive containment and `legalEntityId`; raw `changes` never returned). Red on PUBLISH-RETRY-1's tip too, by reading.
- `posting-rule-customize-form` R2 helper typed `body: object` (tsc); 249C's own typing taken.
- Sentence/code greps: the only product sentence removed ("This task is expired, unavailable...") meets no test.

## Records that came in uncited, now "CI tier: pending full"
BATCH-249A, BATCH-249C, HOLD-EDIT-1, INTERCOMPANY-REVERSAL-ASSET-1, POSTING-RULES-1 (added), POSTING-RULES-2 (added), POSTING-RULES-3, PUBLISH-RETRY-1, TASKS-SURVIVE-1, TASKS-SURVIVE-2, TASKS-SURVIVE-3 (line made exact), TASKS-SURVIVE-DESIGN-1.

## Controls run red here (sandbox; MUTATION_RED and restored)
batch-249a-meanings-stock-skips-booking-check (2 killed), cancel-effects-mark-over-limit (4), -compiled-fact-dropped (5), -reader-rung-missing (1), -draft-keeps-cancelled-state (1).

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 fake-docker; tree `a247cf82b`, the merges after `0a7f0c325` change control manifests, docs and one test's typing)
- typecheck, `eslint .`, `prettier --check .`: exit 0. `git diff --check origin/main HEAD` clean. regen-shared --check current; pack --check 0 moves (170 shards); expected-red validate OK (4669 entries, 415 manifests); check-records exit 0 (report-only).
- Union proof, all eight merges: 0 missing, 0 extra, 0 doubled; final 407 PostgreSQL files, 917 top-level names, 363 tagged files in 170 shards.
- Schema: this sandbox's glibc 2.39 `en_US.UTF-8` swaps the two `attest_booking_approval` overloads, so a `C.UTF-8` cluster: `check:schema` PASS on the base (209); both snapshots regenerated identical on the base and identical to the committed ones on the merged tree (214). Against base: 6 routines and 1 trigger redefined, 0 moved.
- Unit: compile-perf 5/5; core 2783/2783 (first run 2777/2778: the G16 red); walkthroughs 477/479 under two PostgreSQL queues: logistics-discovery's isolated compile hit 90 s (1 subtest + parent); that file alone 89/89.
- test:compiler 235 pass, 1 skipped; test:integration 465 pass, 2 skipped.
- test/architecture: 393/399. The 6 are sandbox-only, red on the base too (run there): 3 container-guard (`docker ps`), 1 lock deadline, 2 unrecordable lease (root writes read-only files).
- PostgreSQL, all green: journeys from-blank-sale 1/1, from-blank-purchase 1/1, staff-return-refund 1/1 (red before the helper fix), staff-fresh-inflow 3/3, staff-booked-inflow 1/1, document-stock-issue 13/13, staff-approver-raise 1/1, fixed-assets-product 19/19, module-storage-transition 25/25 (`C.UTF-8`; 23/25 under `en_US`, same 2 snapshot reds on base). Added/touched: verification-retry 1-6 (1,3,2,1,1,1), verification-cleanup-order 2, document-numbering 15, hold-edit 6, hold-edit-customer-decide 1, posting-rule-step 3, -mirror-guards 1, -customize-form 2, intercompany-reversal-asset 7, confirmation-grant-rows 6, -stock 6, -survive 7, tasks-survive-today 13, -staff 8, posted-freeze 1. Helper reach: staff-receipt-payable, -refund-settlement, -deposit-settlement, -supplier-settlement, -stock-cycle, -stock-planning parts 1 and 2: 1/1 each.

## Not verified
- Hosted timings and the shard layout's fit; the full CI run.
- 249B's and 249C's own new controls were not re-run red here (validate only); their lanes ran them.
- Six PostgreSQL files (hold-edit x2, verification-retry-5, verification-cleanup-order, staff-approver-raise, refund's first run) ran before the 248 re-merge (a staff-worker wait in a helper).
- PostgreSQL files not listed above. BATCH-248B's `02ff9303a` is not in BATCH-248 and not merged (not in the brief).

## Test it yourself
1. `node scripts/regen-shared.mjs --check` and `node scripts/pack-postgres-shards.mjs --check`: current, 0 moves on 170 shards.
2. PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-return-refund.test.ts` (~14 min): 1 pass; the retry meets "This review has expired" on the other pilot.
3. `node --import tsx --test test/unit/cancel-effects.test.ts`: 21 pass, including the N2 case.

## Decisions (one line each)
- Schema snapshots are proven and compared on a `C.UTF-8` cluster: it reproduces CI's committed order on the unchanged base; `en_US.UTF-8` here does not.
- The other-pilot assertions name `OPERATION_REVIEW_EXPIRED` exactly rather than accepting either code.
- Lanes that moved after their first merge (249B, 249C, 248) were merged again: control manifests, docs and fixes.
