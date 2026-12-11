**MERGE** — fix round 1 closes FIX 1 for both scenes and I found no new harm path. Two things travel with it, neither a defect in `70d04ad63`:
- **Train:** reader rung 106 is now taken on `origin/main`; the Return reader must be renumbered, and no green run covers this packet on current main yet.
- **Owner:** no ruling is recorded on the trade-off the first review named, and the fix extends it to a later no-show booking as well as a cancelled one.

Read at `70d04ad63` against `2bb908ca1` and `origin/main` (`aae9fe1a0`). Nothing was run locally.

CI: the green full run for this head (48513013083, PR #237) tested `d2fa81f08`, the merge of `70d04ad63` into `931bf9158`. That is main before #225 and #230, so it does not cover the rung collision below. The record at the tip still says `CI RUNNING` and cites an older run.

## 1. The fix (`db/migrations/0138_linked_step_return.sql:97`)

- **Closes FIX 1.** The only production change since `2bb908ca1` is the `ORDER BY (f.state='returned') DESC, start DESC, booking_id DESC`. In both scenes the returned booking of the 4th is now read, so the review gives `alreadyReturned` with a token.
- **Never a returned booking when a live one exists.** The query runs only under `IF live_id IS NULL` (`:87`); the live read (`:71-76`) is unchanged.
- **Never returned twice.** `alreadyReturned` attests nothing and makes no engine call (`linked-step-runner.ts:502-508`, `:644`); the run row has no booking request key.
- **Same unit, role, visit, company.** The read is still keyed on tenant, environment, the role's slot and the visit A's link names (`:92-93`). The confirm re-derives the booking and compares id, revision and outcome (`runner.ts:631-639`), and checks company (`:622-627`). The unit named on the screen is the returned booking's own unit (`runner.ts:389-390`), not the cancelled booking's.
- **Several returned bookings.** The latest by start wins, with a fixed tie-break, as before the fix.

**The named trade-off: yes, the new ordering does it.** That is the fix seen from the other side. The pickup links to the visit, not to a booking, so the engine cannot tell which booking it was meant for.
- A pickup meant for the cancelled booking of the 10th now completes against the return of the 4th.
- It also does so when an earlier pickup already recorded that return; `linked_step_runs` has no one-run-per-booking rule. This was already possible before the fix when no later booking existed.
- The same holds for a later **no-show** booking (the migration comment says so). Before the fix this stopped with "was marked no-show".
- A no-show booking on a tracked role can still be handed over inside its agreed hours (`0088:516-527`, `0126:215-216`), so a unit can go out on that visit after the pickup completed. That adds no new harm: a fresh hold, confirm and hand over on the same visit does the same after any completed pickup.
- Nothing is written to any booking in these cases.

**What the person sees before confirming** (`linked-step-review.ts:51`): "U-1 was already returned on Visit Order A by Alice at 2031-03-04 13:00 UTC. Confirming records that, as Bob; nothing is returned again."
- It shows the unit, the visit, who returned it and the date and minute.
- It does not say that a later booking was cancelled or marked no-show.
- "someone" replaces the name when the returner has no staff display name.
- The visit's own record afterwards shows the pickup, the confirmer's time, and the same who and when (`:123`).

If the owner prefers the stop for cancelled or no-show, that is a new ruling and a later migration, not a blocker.

## 2. T19h and the control

- **T19h** (`test/postgres/linked-step-return.test.ts:459-544`) runs both scenes on the real engine. The fixture's bookings are on 2031-03-04 and the cancelled hold is 2031-03-10, so the cancelled one does start later.
- Each scene asserts the outcome, that the reviewed booking id is the returned one, a token, a succeeded confirm, one run, `alreadyReturned`, and no request key. Scene 1 also asserts one return row.
- **Control `linked-step-return-latest-by-state`**: its `original` occurs exactly once at the tip (0138:97), as do the other 17 S1 and S2 originals. The mutant edits a plpgsql `ORDER BY` with no `$n`, so it cannot die on 42P18.
- Under the mutant the cancelled booking is read, the outcome is `noBooking`, and the first assert fails with "a cancelled booking hid the return", the declared reason. Scene 2 would fail the same way.
- I rely on the record's evidence run 48470338276 for the kill itself.

## 3. Main merge `26a9737d7`

- No lost hunk. Against its main parent the merge differs only by the packet's own files; against its packet parent it differs only by #232's three files.
- `0138` and `linked-step-runner.ts` are untouched by the merge; the runner is byte-identical to `2bb908ca1`.
- Main's S29, S29b, S35 and S37-S39 hunks in the discovery test and the audit rows are all kept; only S42 differs.
- **Migration order.** `origin/main` still ends at `0137`. No migration from 0133 to 0137 touches the 0132 objects that 0138 replaces, so it applies as next.

**For the train (still owed):** `origin/main` now has `SET_RELATION_OPERATION_READER` at rung 106 (LINK-SET-LATER-S1, #230). The packet's `LINKED_STEP_RETURN_OPERATION_READER = 106` (`packages/canonical-model/src/linked-step.ts:23`) must become 107.
- The tree the green run tested (`d2fa81f08`) still has 106 and has no `link-set.ts`, so nothing has checked the two readers together.
- `reader-rungs.ts` and `document-posting-engines.ts` will conflict at the same lines; `ci.yml`, `package.json`, `run-matrix.sh`, three architecture tests and `test/helpers/reachability-producers.ts` also overlap.
- The unit test title "rides rung 106" and the record need the new number.
- The migration text names no rung, so nothing frozen is affected.

## 4. S42 test move

No coverage lost.
- S42 is still asserted `accepted` in the step loop, applied on a chain that holds S41 (`rental-customize-discovery.test.ts:419`, `:468-475`).
- It is compiled in its own sandbox compile as `[...chain, S42]`, asserted `compiled` (`:533-553`). That is stronger than the removed check, which only looked for the patch in the chain.
- S42 is no longer inside the S18 and S22 billing probes' compiles; the walkthrough never needed that.

## 5. Open gaps from the first review: all follow-ups, none blocks the merge

- **No concurrent Return test.** Follow-up, first in line. The code serialises on `booking_apply`'s owner cursor lock and rolls A back on `booking.closed` or `booking.staleRevision`; the already-returned branch writes nothing to the booking.
- **No id/revision compare test on the already-returned branch.** Follow-up. The compare is one shared line (`runner.ts:634-639`) killed by S1's control.
- **T19 does not assert `handed_over_at` on the `returned` branch.** Follow-up. The join-row control covers the derivation through T19b.
- **`assert.rejects(s.review('AGENT'))` has no matcher** (test `:442`). Follow-up, still present.
- **Cross-company link (T15) absent.** Follow-up. Both guards are in the code (`runner.ts:380`, `:622-627`) but no test or control in either slice exercises them. I would do this one second.
- **No test for defect 1's scenes.** Closed by T19h.

## Follow-ups (tests and wording)

- T19h has no scene for "an earlier returned booking plus a live later one reviews `return` on the live one". The guard is structural today.
- T19h's two scene names say `t19g`.
- For a Hand over role the new ordering changes "was cancelled" to "is closed" when an earlier rental was returned (disclosed in the record). The cancelled wording was the more useful one; scoping the state-first order to Return roles would restore it in a later migration.
- The three wording items from the first review are unchanged.
- The record's line 4 and status should cite the green run on the final head.

## Orchestrator ruling (2026-12-10 22:20Z)
- MERGE at the pin `70d04ad63`, integrated through TRAIN-2 (migration renumbered 0138 -> 0139, Return reader rung 106 -> 108 behind SET_RELATION 106 and DIVISION 107 by the train; the train's full CI is the first run that checks the readers together).
- Trade-off ruling (owner accepts recommendations): keep as built. When no booking is live, a pickup completes against the latest real return, also when a later booking was cancelled or marked no-show. The screen names the unit, who returned it and when, and nothing is returned twice. A stop for cancelled/no-show would be a new ruling and a later migration.
- Follow-ups (not blockers): the first review's control/test gaps (concurrent Return, already-returned id/revision compare, T19 `handed_over_at`, unmatched `assert.rejects`, cross-company T15) and wording items go to a LINKED-STEP test slice.
- Both review files were committed here after the pin; they reach main with the next train that carries a LINKED-STEP packet.
