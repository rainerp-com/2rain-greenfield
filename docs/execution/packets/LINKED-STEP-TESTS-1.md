# LINKED-STEP-TESTS-1 — the tests and controls owed by LINKED-STEP-S2 and LINKED-STEP-MOVE-S1

Status: AMENDED (built; full CI rides an integration train)
CI tier: full (pending)

Tier Critical (bookings; linked-step runner, interpreter and trust paths are mutated by controls only). Tests only: no production line changed. Branch `packet/LINKED-STEP-TESTS-1` from `origin/packet/LINKED-STEP-MOVE-S1` (`03f2f4fa`) with `origin/packet/TRAIN-2` (`72a9839d`) merged two-parent (`f2208542`): MOVE migration 0138 -> `0140_linked_move_runs.sql`, `LINKED_STEP_MOVE_OPERATION_READER` 107 -> 109 (DIVISION 107, RETURN 108), shards 79/80/83 unioned (77, 78, 81, 82 reserved). Owed by: `docs/execution/reviews/LINKED-STEP-S2-confirm.md` (Orchestrator ruling) and `LINKED-STEP-MOVE-S1-confirm.md` (F1, ruling). Stops: none.

## Claims (owed item -> test -> control)
1. S2 kept trade-off (owner 2026-12-10): no booking live -> the pickup completes against the latest real return when a later booking is no-show -> `T19i` -> `lst1-return-noshow-latest-by-state`. Cancelled: existing `T19h` / `linked-step-return-latest-by-state`.
2. S2 concurrent Return (first in line) -> `T19l`: two pickups confirmed together, and the step racing a Return by hand in both orders, each queued on the booking owner-cursor lock (asserted via `pg_stat_activity`) -> one return, one completion, the loser refused and unmoved. No control: three independent engine fences (`booking.closed`, `booking.staleRevision` at 0126:216-218, `booking.invalidState` in `booking_fulfil` 0088) each refuse the second Return alone.
3. S2 id/revision compare on the already-returned branch -> `T19k` (revision bumped after review; another booking handed over and returned after review) -> `lst1-return-already-returned-revision`, `lst1-return-already-returned-id` (branch-scoped mutants).
4. S2 T19 `handed_over_at` on the returned branch -> `T19` asserts it equals the return row -> `lst1-return-join-time-returned`.
5. S2 unmatched `assert.rejects(s.review('AGENT'))` -> `T19d` matches `SemanticOperationPolicyDeniedError` for the pickup's operation -> `lst1-return-review-channel` (AGENT admitted to the review allow-list).
6. S2 cross-company T15 -> `T15r` (visit row planted in a second company under the FK) -> review `unavailable` (`lst1-return-company-review`); confirm refused on both branches (`lst1-return-company-confirm`, killed by the already-returned scene: on the will-return branch `booking_apply` also refuses with `booking.endpointUnavailable`).
7. S2 "earlier return plus a live later booking reviews Return on the live one" -> `T19j`. No control: structural in two places (the SQL reads `latest` only when `live_id IS NULL`; `linkedStepBooking` prefers `live`).
8. S2 T19h scene names `t19g` -> `t19h`.
9. MOVE-S1 review C1 (amendment 1a, guard read set) -> `C1:` in `linked-step-move-controls.test.ts` (rule on Send out reads a linked Route's Driver; stepped and by-hand agree, filled and empty) -> `linked-move-guard-read-set` (empty set to `prepareMutationOnClient`).
10. MOVE-S1 review C2 (amendment 1b, parent guards) -> `C2:` (a Stop line under a Trip whose update requires "Status is not closed"; closed Trip refuses the stepped Finish as by hand, open moves) -> `linked-move-parent-guard-behaviour` (`parentGuards: []`). The source-regex control `linked-move-parent-guards` is kept (not weakened).
11. MOVE-S1 review C12 (item 2) -> `C12:` (a Customize workflow on "Visit moved Reserved -> Out" is claimed once after a stepped confirm and once by hand; a second poll claims nothing) -> `linked-move-workflow-once` (drops the child action switch, `postgres-trust-service.ts`); dies at commit ("semantic operation execution failed"): no single mutant makes the workflow silently start zero or two times.
12. The MOVE-S1 manifest's and unit test's "C1/C2/C12" labels (company, epoch lock, found by link) relabelled "Company", "Epoch lock", "Found by the link".

## Decisions
- C2's closed parent is planted (admin `UPDATE`), and the Trip update precondition is one direct authored edit: no Customize release can close such a parent (field preconditions guard both images; a header lifecycle makes the line move inadmissible, `linked-step-admission.ts:103-112`).
- No-show and the revision bump are planted (admin, triggers off): the release declares no No-show or Correct actuals task.
- `renumber-migrations` rewrote LINKED-STEP-MOVE-S1's frozen record-claim to 0140; restored to 0138 (it reads the frozen range).
- Schema snapshot kept as merged: the local regeneration differs only in the order of two same-named overloads (collation).
- S2 wording items (review "Wording") are product text, not tests: not in this packet.

## Controls (`test/evidence/LINKED-STEP-TESTS-1.expected-red.json`, 10)
Claims 1, 3-6 (7 entries) and 9-11 (3 entries) above. No mutant removes or rebinds a `$n`. `CLASSIFIED` 689 -> 691.

## Gates
- Defect found: none silent. Stepped and by-hand agreed in every scene.
- Local at `931988e88` (Node 22.23.5; PostgreSQL 16 via scripts/dev/fake-docker.sh): typecheck, eslint, prettier clean; `test:unit` 1526/1526; `regen-shared --check` current; `linked-step-return` 12/12 (145 s), `linked-step-move-controls` 3/3 (130 s), unit `linked-step-move` 15/15. `expected-red.mjs run`: all 10 entries of this manifest killed as declared and restored, plus the three relabelled MOVE-S1 entries (`linked-move-company`, `-epoch-lock`, `-found-by-link`). `check-records.sh` (report-only in build mode): no LINKED-STEP finding.
- Full CI: not dispatched (rides an integration train).

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/linked-step-return.test.ts` (12 tests, about 3 min).
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/linked-step-move-controls.test.ts` (3 tests, about 2 min).
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/LINKED-STEP-TESTS-1.expected-red.json` (10 reds, restored).

## Filed
- A closed parent refuses a stepped move as `stale` ("changed; check and confirm again") while by hand it says the parent precondition does not hold: `refusalForMoveCode` maps `MODULE_OPERATION_PRECONDITION_REFUSED` to `stale` (`linked-step-runner.ts`). Announces itself; nothing moves.
- A step Return losing a race is refused (any `MODULE_LINKED_STEP_REFUSED` reason; the S2 review's wording item), pinned by code only.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LINKED-STEP-TESTS-1","base":"f220854221471cc52807a5de74b7d80efb26932c","head":"931988e8854b31e55c6a5f41091893db826ed43e","changedPaths":["docs/execution/packets/LINKED-STEP-MOVE-S1.md","test/architecture/expected-red-live-target.test.ts","test/evidence/LINKED-STEP-MOVE-S1.expected-red.json","test/evidence/LINKED-STEP-TESTS-1.expected-red.json","test/helpers/linked-move-controls-fixture.ts","test/postgres/linked-step-move-controls.test.ts","test/postgres/linked-step-return.test.ts","test/unit/linked-step-move.test.ts"],"symbols":[]}
```
