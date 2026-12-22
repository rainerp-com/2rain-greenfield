Verdict: REVISE
14aaa8c40072bd2792ee8446c18308b20b826f08

Round 2. Read: the packet's own commits after d2568614c (f08036422, 97c36af6b, 126de21c0, 55432987d, 4e435dfe6, 14aaa8c40) and what the merges 8d56e04e6, d9d8fc04d and 85347d644 changed by hand. "Ran" means pure functions of this commit run with node in a folder of my own (the three-in-one company with a few more Customize changes, compiled); no database.

Round 1: B1 (order of two changes) and B3 (dates) are closed at the cause. B2 is closed for the design in its example, not for the next ordinary one (A below). B4 is closed for the assistant; the same silence is still there in one kind of Task (B below).

## Blocking

**A. A rental whose return sends the unit to a check first does not count as holding it: the job frees the unit under it, and then the rental cannot be ended.** `packages/postgres-provider/src/record-holds.ts:48` (`givesBack`) and `:68` (`holdersOfMove`), `linked-step-runner.ts` `moveStepOutcome` (`!blocked` returns the old outcome), `packages/canonical-model/src/record-hold.ts:259` (`gives`).
- "Giving back" is read only as a step from a stage that stops bookings to one that does not. A return that goes Out > Awaiting check, where Awaiting check also stops bookings, is therefore no give-back. The rental then holds nothing, and its return keeps the old rule: refused unless the unit stands exactly in Out.
- Ran, on the design of `booking-edges-stages.test.ts` with one change: "End hire" does "Take to check" (Out > Awaiting check), and "Checked" (Awaiting check > Available) is pressed by hand. It applies and compiles without a word. For "Back in service" `holdersOfMove` lists Jobs only.
  1. The unit goes out on Rental 1 (On hire), breaks, and Job 1 takes it in: In repair.
  2. Job 1, "Return unit to service": outcome `move`, can be confirmed. The unit becomes Available while Rental 1 still says On hire. Nobody is told. "Back in service" by hand would do the same.
  3. Rental 1, "End hire": outcome `wrongState`, no token, refused. The same if the rental ends first, while the unit is In repair.
- The only way out is to press "Hand out" on the unit by hand, a fiction. With the rule "Hand out is refused while it is booked", which that test design also has, the rental's own booking of the unit, where it made one, forbids that too as long as it is live.
- So claim 1 is untrue here ("a record between its take in and give back moves holds the record", "whoever holds it can always finish: its own hold ends, wherever the unit was moved since"), and so is ruling (2) of the round. The "Left" list does not name it. Checking a unit after a hire is ordinary in rental and repair, so this will be built.
- Fix: a hold begins with the step that takes the linked record into a stopped stage and ends with this record's next step on the same link that takes it out of that stage, whether or not the new stage stops bookings too. Such a step also always lets go: `move` when the unit stands where the step starts and nobody else holds it, otherwise `stillHeld` or `letGo` with its sentence. `mutualWaitProblem` reads the same functions and must follow. Take care that a taking step from one stopped stage to another (Out > In repair, "Take unit from hire") stays a taking step.
- Test: the four presses above on PostgreSQL in both orders: the unit is not Available before both let go, and both records can finish. One control.

**B. A warning on a line's action is never shown.** `apps/web/src/surface-composition.ts:5257-5285`.
- The new loop reads the record to look at from a `record` or `input` binding, or from `selected` only when the step has `each`. The actions Customize makes for a line table (`packages/customization/src/apply/lifecycle.ts:416-482`) bind `selected` without `each`. For those the list of records is empty, so nothing is asked and nothing is said.
- Ran: a line table "Machines" on Rental orders with a link to Fleet units, stages Planned > With customer > Back, and the rule "Hand over warns while the linked unit is not Available". The form offers it, it applies and compiles, and the owner approves "Hand over on Machines warns the person, who may still confirm, while the linked Fleet units is not Available." The compiled page action has one step, `recordId` from `selected`, no `each`.
- Then: a person selects the line whose loader is In repair, presses Hand over, reads a review without a warning, confirms, and the line is With customer. A line has no page of its own, so this is its only route on the pages. Refusals are not affected.
- This is ruling (4) of the round ("every route that asks somebody"), and claim 3 says "in a Task" without a limit. The code's own comment says "every record it is asked to move that is known by now": the selected record is known.
- The same loop is silent for a record that an earlier step of the same Task creates (`source: 'step'`). The assistant stops there when it runs; the Task neither stops nor says so, and the record does not list it.
- Fix: resolve `selected` without `each` like the others (`resolveValue` already does). For a binding that cannot be known yet, say in the review that it could not be looked at, or list it. Test: this line table, with a control.

## Not blocking
- "Letting go without moving the unit needs no right on the unit" (Decisions) is true for `letGo` only. For `stillHeld`, which moves nothing either, `#reviewLinkedMoves` and `runLinkedMove` still ask for the right, so a person without it cannot finish the job. Do the same for both, or correct the sentence.
- "Return unit to service on Jobs does not wait: its own linked step makes the Fleet units Available": when another job holds the unit, the job closes and the unit is not Available. The review of the press says it; the owner's sentence should add "unless another record still holds it".
- The refusal of a dead end advises "Make the rule leave out a record with no Fleet units linked". For a rule that is live already this cannot be done (the record: a rule can be added, not removed). Name the other way out too: leave the linked step off.
- `ordinaryMove` in the gateway is a second copy of the compiler's admission rules for a linked move. I found no case in which they differ now; a test that compares them would keep it so.
- "Take back is not done yet" under `stillHeld` reads as if this record had to come back; it does not.

## What held up
- B1: conditions stay on every move into the stage; the compiler leaves out one that the move's own step fulfils, read from the design as it stands. Both orders give the same stored design, taking the step off brings the rule back and the preview says so, and the dead end is refused when drafted and at compile. Ran the packet's two unit files: 14 of 14 green.
- B2 as described: rental Out and job In repair, either first. The last one uses the unit's own ordinary move from where it stands; a move that needs an approval, values or a right the person lacks is left for a press by hand, and the hold ends. The person's own right is asked for the move that really runs.
- Two people at once: `stillHeld` and `letGo` lock the unit FOR UPDATE and read the holders again; `move` is caught by the state writer's own check. Two records reviewed as "still held" cannot both leave. Three holders follow the same path. A review from before somebody took hold is refused as stale. A changed token cannot skip the step's own move.
- Holders that are cancelled or archived let go; one that is restored holds again and can finish. An archived unit refuses its job's return until it is restored (listed). A second taking move and "Reopen" are listed.
- B3: empty, half empty, turned round, equal and unreadable dates each have a sentence, on the page and in the review of Hold.
- B4 on the assistant: the warning is in the plan, its reasons and the receipt; no AI-employee setting passes it; one that arose later stops the step. Moves with a linked step are not the assistant's to make. The approver and the person who asks for approval read it, names only under their own reads.
- Migration 0237 is the file round 1 read, renamed without a change. BATCH-254 27350d567 has one body of `booking_move_open` (0205); every clause of it is kept, with the same arguments, search path, UTC, SECURITY DEFINER and grants. The one changed line skips 0196's guard only for an empty state field, which no writer sends.
- Merges: every conflict keeps both sides. `signed` with `warn` is refused in the form, in the change and for the assistant. No permission, grant, tax, currency or access choice was added; no industry word decides anything.

## Controls
All 25: the `original` text occurs once in the file it names. The 16 new ones match what they claim, except that the four for dates put a fault in (skip this one sentence) instead of removing a protection; they still prove the tests look at each kind. `tio-return-wrong-cost` keeps its amount (1.00 short). Missing: one for A and one for B.

## Join notes for BATCH-256 (ed1214fc2)
- Migration: 0237 to 0240 are taken (0237 receipt names, 0238 money to bank, 0239 billing line covers, 0240 shared names): this becomes 0241. The number also stands in comments of `move-conditions.ts`, in the controls and in the snapshot. GREEN-TAG-1's 0238 follows as 0242.
- Readers: `BOOKING_PERIOD_SURFACE_READER` 145 and `MOVE_CONDITION_OPERATION_READER` 147 become 152 and 153 (base to 150, SHARED-NAMES-1 151). `move-condition.ts` does not conflict, so git keeps 147 without a word although LAYOUT_FILL has it.
- Shards 221 to 230 are taken there (up to 247).
- Text conflicts with 256, the same 17 files as with 255: ci.yml, package.json, run-matrix.sh, reachability-producers, expected-red-live-target, `surface-composition.ts`, `link-set-dependents.ts`, `billing-generate.ts`, `billing-quote.ts`, the gap table, THREE-IN-ONE-1's controls, `three-in-one.ts` and five of its journeys. In `billing-generate.ts` keep RATE-CARD-1's reason and these From/To words. With 254's last tip only ci.yml conflicts.
- THREE-IN-ONE-1's `three-in-one-one-unit.test.ts` (shard 235 there), part 1, goes red and must be turned: after job A returns, Loader 1 stays In repair, the review names Job B, and it can be booked only after Job B returns it. Do not delete the part. Part 2 (a booked unit is sold) is BOOKED-STOCK-1's.
- BOOKED-STOCK-1 (075a15b5a): 18 files conflict, among them `surface-runtime.ts`, `plain-refusals.ts` and `billing-generate.ts`; its 0231 needs a new number. It does not touch `booking_move_open`.
- BOOKED-STAGES-1 (9239f9afc): merged on trial with this tip, git carries the rename into `guard-move.ts` (import and call): no `settleSignedTerms` is left in code. Joined through a hand-made `guard-move.ts` it can come back, so search for it and typecheck. It conflicts in `compiler.ts`, `reader-rungs.ts`, `render.ts`, `document-posting-engines.ts`. Its later "Change the contract" move does not carry rules made earlier on that stage (listed here).
- GREEN-TAG-1 (6620083ee) now holds this branch up to 4e435dfe6, so all code of this round, and merges with this tip without a conflict. Its 0238 replaces `booking_move_open` after 0237 and must stay after it. A and B reach it: it must take the next fix as well.

## Not verified
No database, browser, control or production build was run. The lane's gate and control counts are its own. In A the compiled design, the holders and the review's outcomes were run with a stand-in for the database; the refusal by the "while booked" rule is read. In B the design and the compiled action were run; the missing warning is read from the code.
