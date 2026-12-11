# LINKED-STEP-S2 — completing a pickup, confirmed by a person, also returns its rental booking

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48661523924/attempts/2

Tier Critical (booking writes, grant path, migration). Base `origin/main` `506750fd6`; branch `packet/LINKED-STEP-S2`. Design `docs/design-notes/LINKED-STEP.md` §11 S2, rulings Q8, R1-R5; S1 record `LINKED-STEP-S1.md`. Migration `0138_linked_step_return.sql` (next on the base; renumbered at integration). Reader rung 107 (`LINKED_STEP_RETURN_OPERATION_READER`, operation family; 106 went to LINK-SET-LATER-S1 on main, renumbered by `renumber-rungs.mjs`). Shard `postgres-77` (was 80; main took 76 and left no gap). Why: WALKTHROUGH-REAUDIT-1 item 3 (check-in must return the unit). Stops: none.

## Claims
1. `addLinkedStep` takes Return (`return` on a unit or pool `booking.fulfilment/v1` role, confirmed by a person) as the second linkable operation on the same member; admission refuses anything else by `A linked step does Hand over or Return on a unit or pool booking of the linked record type.` (class: `cannot hand over or return a class booking`). A release with a Return step asks for rung 107 (a 103 runtime would refuse it at review).
2. The Return step sends no `returnedQuantity`, no `effectiveAt` and no `reason` (Q8, P5): the engine returns what is out at the confirmation moment, so the use leg (possession, the bill) ends then. The same command bytes are attested by the existing issuer and matched by `booking_apply`; no new grant writer.
3. Outcomes by the booking state read (0138, read-only): in use → `return`; held or confirmed → `notOut`; none live and the latest booking returned with a return history row → `alreadyReturned`; otherwise `noBooking`. R1 for Return: the re-derived booking's id, revision and outcome must equal the review, else `stale`; already returned counts as done only when the review showed it, attests and consumes nothing (R3), and the join records who and when from the booking's own return row.
4. R4 for Return: the Return permission (the engine's own predicate, `mayHandOver` = the step operation's permission) is required on both branches; the review says so up front.
5. All or nothing as S1 (same runner, same transaction, refusal raises). Recorded on both records: A's change document carries the step; B's block reads the Return role's runs ("Returned by Kim at …, from Pickup P-1."; "… already returned by …").
6. Billing (BILLING-BINDINGS-1B2): a Return through the pickup leaves the same possession legs, quote and drafted charges as the booking's own Return at the same instant (T19g: 60.00 both). BOOKING-START-GUARD holds: the start of a booking returned through the step still cannot move (T19).

## Decisions
- Already returned counts as done when reviewed so: S1's Q3/Q6 ruling applied to Return; without it a pickup could never complete once someone pressed Return by hand (the design read's Q3/Q6 finding).
- The operation (start/return) comes from the state read, not a new catalog field: compiled steps keep their S1 bytes.
- "A declared numeric argument may supply the quantity" (§11 S2, "may") is not built: omitted by default is the ruling; a partial return stays a manual Return.
- `handed_over_by`/`handed_over_at` hold who and when the step's booking event was recorded (hand-over or return row); no column rename (pre-tenant, nothing to migrate, smaller diff).
- B's block heading is "Linked steps" (it now lists returns too).
- The drafter exception for `addLinkedStep` now names "LINKED-STEP drafter (after slice 2)": the design's S2 is Return, not the drafter.
- Discovery S40-S42 and the audit rows are added here as PR #232 (WALKTHROUGH-REAUDIT-1, open) writes them, S42 flipped to accepted; the merge with #232 keeps this S42.

## Controls (`test/evidence/LINKED-STEP-S2.expected-red.json`, 4)
`linked-step-return-no-time` (P5/Q8: a sent time ends possession early; T19), `linked-step-return-permission-already-returned` (R4; T19f), `linked-step-return-join-row` (0138: the join reads the return row, not the hand-over; T19b). S1's `linked-step-reviewed-booking` re-pointed to the shared compare (`linkedStepBooking`); S1's class sentence updated. On CI (evidence.yml, head `7ea9d64bd`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48460821892 — all five (the three new, the two touched S1 entries) killed with the declared reason and restored green. `CLASSIFIED` 680 → 681 (the 0138 control); `expectedTableCount` unchanged (no table).

## Gates
- Merge with main after #225 and #230 (`7d6342b19`): registries unioned, shard 80 → 77, rung 106 → 107; no migration on main since the base, so 0138 stands. Full CI attempt 1 and the PR's own full run 48667742777 were red only on composed test 7 (300 s timeout; main's own full run 48653159672 passed it at 293 s); the one whole-workflow re-run (line 4, attempt 2) is green, all 107 jobs, conclusion verified.
- Discovery fix `70d04ad63`: S42 compiles as its own probe (the BILLING probe compile hit 90 s with S42 in the shared chain); full CI 48513013083 green.
- Full CI on `7ea9d64bd` (every code commit; after it only this record): the run on line 4, conclusion verified `success` (99 jobs green, 1 skipped), shard 80 included. Base `origin/main` `506750fd6` unchanged at dispatch.
- Local (Node 22.22.2; PostgreSQL 16 via a fake-docker shim): typecheck, `tsc -p tsconfig.build.json`, eslint, prettier clean; `test:unit` 1399/1399; PostgreSQL `linked-step-return` 6/6 (262 s; T19g also on 22.23.5), `linked-step` (S1, on 0138) 14/14.
- Schema snapshot: evidence run 48459344212 said DIFFERS (+33 -5); regenerated locally on a C-collation cluster with the same +33 -5 (artifact download is blocked from this sandbox). Fresh-tenant replay snapshot IDENTICAL.

## Fix round 1 (critical review, verdict FIX 1)
- Finding: with no live booking, 0138 read "the latest booking" in the role by start alone, any state; a cancelled booking starting later (a hold for the 10th, cancelled, after a hand return on the 4th) hid the return: every review said "was cancelled", no token, the pickup stuck. Fixed: `ORDER BY (f.state='returned') DESC` before start, so a booking that went out and came back wins over one that never did (cancelled, no-show). Same read for a Hand over role: there it only changes a stopped line's wording ("is closed" for "was cancelled").
- T19h (PostgreSQL): a cancelled later hold after a hand return, and a cancelled hold then an earlier rebooking handed over and returned; both review `alreadyReturned` with a token and complete once, nothing returned twice. Control `linked-step-return-latest-by-state` orders by start alone and dies on `a cancelled booking hid the return` (no bound parameters involved; locally killed and restored). `CLASSIFIED` 681 → 682. Schema snapshot: the function body's new lines, edited in place.
- The review file was not on the branch or `main`; its "Controls and tests" and "Wording" items were not available to this lane and stay open.
- Gates: full CI on `ec1a9b04b` (line 4), conclusion verified `success` (99 jobs green, 1 skipped); controls https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470338276 (all six killed as declared, restored green); snapshots https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470341745 (both IDENTICAL). Local (Node 22.23.5; PostgreSQL 16 via a docker shim): typecheck, eslint, prettier clean; `test:unit` 1399/1399; `linked-step-return` 7/7; `linked-step` (S1) 14/14.

## Test it yourself
1. `node --import tsx --test test/unit/linked-step-return.test.ts` (7 tests, about 1 min).
2. With Docker: `node --import tsx --test test/postgres/linked-step-return.test.ts` (shard 80).
3. Customize, after S1's Delivery: add "Pickup" (company-owned) linked to Visit, lifecycle Open → Completed ("Complete"), then `{"kind":"addLinkedStep","entity":"<pickup>","action":"Complete","link":"<pickup_visit>","operation":"<visit_rental_return>"}`. The preview says completing a Pickup also returns the Equipment.
4. Hand over a unit on a Visit; open a linked Pickup and choose Complete: the page says it will also return the unit; confirm. The Pickup is Completed and the Visit's unit shows Returned; on a rental billed by possession, the bill stops at that time.
5. Before the unit is handed over, Complete shows "… isn't out … yet, so there is nothing to return." instead of the button.
