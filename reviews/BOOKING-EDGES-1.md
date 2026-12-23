Verdict: REVISE
8860a7cab1ebb7bfa35b501b638e7cddcf44031b

Round 7. Read: the packet's own commits after 0cc107538 (d6650bc05, 8161fbcba, b3a04a439, 094091def, 76853476f, 8860a7cab) and what its merges of batch 259 changed by hand; `0260` and `0261` against the last live bodies. "Ran" means pure functions of this commit with node in a folder of my own; no database. Round 7's points 1, 2, 4, 5 and 6 are done at the cause; point 3 is done for the ordinary case. Part 2 of round 6 is reviewed here for the first time, and the first defect is in it.

## Blocking

**B1. After an exchange and the Return, the record's next action takes the unit it gave back.** `packages/postgres-provider/src/linked-step-runner.ts:475` (`moveTargetNow`, `taking` is `does === 'keeps'`), `0261` `record_unit_now` (a returned booking counts only `NOT taking`), and `record_hold_write('took')`, which always asks with `taking` true.
- `keeps` means two things: a step that TAKES a free unit, and a step between two stopped stages after which the record still has it. For the second one the unit must not begin again with the link.
- Ran, with `stepOf` and `moveStepOn` of this commit and `record_unit_now` written over by hand. Hire: Start [Available > Out], End [Out > Awaiting check, "yes, it keeps it"], Close [Awaiting check > Available]. That yes is what the form proposes. Start with loader 1; exchange for loader 2 (loader 1 stays Out, as the review says); the customer brings loader 2, Return; then End:
  - loader 1 still Out: End moves LOADER 1 to Awaiting check, and the hire has loader 1. Close then moves loader 2 from Out straight to Available. The loader that came back from the customer can be booked without its check, and loader 1 stays in Awaiting check with nobody.
  - loader 1 already brought back by hand: End is refused ("not where the step starts"). The hire cannot be ended by its own action; only a change of the signed link helps.
- The review of the action does name loader 1, so a careful person can see it; the right answer is offered nowhere. Without an exchange the same three presses are right.
- In my random model (353,000 walks, 12.7 million presses): 328 moves of the wrong unit, 2,898 refusals of this kind. The same cause for a booking CANCELLED after an exchange, there also for a step that lets go: loader 1 is brought back, loader 2 stays.
- Fix, which I ran in the same model (194,000 walks, 7 million presses, none of these left): (a) begin with the link only for a step that starts in a stage that can be booked; (b) the hold of an exchange ends as every other hold ends, by the record's own step, its cancel or archive, or the next exchange, and not by the booking's Return. (a) alone is not enough: the hold written at End would not count, and the unit could be freed by hand. No column changes, only the rule for `exchange` in `record_hold_counts` and `record_unit_now`.
- (b) departs from round 6's sentence "the order's return lets go of loader 2", if that meant the booking's Return. The orchestrator says so in one line. A hire that never exchanged keeps its unit after Return today, so (b) makes the two alike.
- Test: the hire above on PostgreSQL, Return before End, with loader 1 still Out and with loader 1 back; and a cancelled booking after an exchange. The lane's test has Return before End only with a step that passes on. One control that gives (a) back. The lane's model has no exchange and no Return; add both.

**B2. An exchange does not say what the owner's own rule on the unit's action says.** `apps/web/src/booking-task.ts:659` (`exchangeReview`), `booking-capability-executor.ts` `#exchangeStage`, `ordinaryMove`.
- A rule that WARNS ("Hand out": warn when the linked inspection is not Passed) is read by nobody: the Task looks for warnings only among its own steps (`surface-composition.ts`, `current.action.steps`), and the unit's action is not one. Loader 2 goes out and the owner's warning is lost in silence. Claim 3 of the record says a warning is read before the yes in a Task.
- A rule that REFUSES (a condition, or an older guard rule) is not looked at in the review: it says "Loader 2 moves from Available to Out (Hand out)", and the yes is refused. Nothing is done, stock and booking go back: that part is right. But the reason is lost: the page has no words for `MODULE_TRANSITION_GUARD_REFUSED` of another action, so it shows the code, "earlier steps may have committed" and "Retry same request".
- Fix: ask `previewMoveWarnings` for the action the exchange will press and show it in the review; give the refusal's own sentence (`moveRefusalOf`) on the page, better already in the review. Test: one rule of each kind on "Hand out", through the exchange's page.
- Right already: a right the person lacks and an action that is missing are refused before the yes, at the press again, with nothing done.

**B3. Seven older controls now change a body that is no longer live.** `0261` states `require_record_archivable` whole again, and the controls on it still name `db/migrations/0257_merged_records.sql`: MERGE-RECORDS-1 `merge-unit-still-out`, `merge-customer-link-open`, `merge-credit-still-expected`, `merge-clocked-time-lost`, `merge-asset-in-the-books`; G19-CLASS-RESERVATION `booking-class-archive-member`; BOOKING-1 `booking-archive-check-unscoped`. Mutated there, nothing changes and none can go red. Point them at `0261` and run them. `merge-points-at.test.ts:274` reads 0257 for the same function: it must read the live body.

## For the orchestrator to decide, not blocking
**Which stage does the second unit take?** Built as ruled: the one the first has NOW. Units are exchanged because they break down. If loader 1 was already marked "In repair" when Exchange is pressed, the healthy loader 2 goes to the customer as "In repair" ("Take to repair"); without such an action the exchange is refused and the person is told to Return and book anew, which starts the price again. The page says it before the yes, and nobody is stuck. Better: the stage into which the record's own step put the first one. The hold keeps that action (`taken_by`), so no storage changes.

## Not blocking
- `#pressUnitMove` throws the answer away. `invoke` can answer "unsupported" without throwing; then the exchange would be saved and the unit left free. I found no such case; `invokeTogether` checks `outcome !== 'succeeded'`, do the same.
- An action that needs an approval, or has a step of its own, is refused before the yes, but the sentence says "No action moves loader 2 from Available to Out". Say that the action exists and cannot be pressed here.
- With two ordinary actions between the same stages the first is taken, even when only the second is allowed to this person.
- The stage is looked at before the transaction. If the record takes its unit in that very moment, the hold goes over and the stage does not. Ask again when a hold was passed and no stage was planned.
- After Return, a unit without a counting hold can be merged away; a later step then looks for the merged one (`booking_resources`) and is refused. B1 (b) closes most of it; the rest (an exchange before the first step) needs the survivor.
- Still open from round 6: the list first, then the actions in their natural order: "no" is proposed for "Take in" and nobody asks again when "Finish" gets its step (ran).

## 1. Round 7's points
- **Proposal.** Ran: steps first and list last, a list one stage longer, part of the list: right each time. 24 random companies with 127 changes, each saved: asked steps, answers and meaning agree.
- **An answer names the link**, in the form, for the assistant, in the saved answer and where it is written. Two actions of one type cannot share a name, so the three together name one step.
- **Census.** `record_transitions(` is found whatever stands before it; ran, green.
- **Exchange.** Same transaction, after both stock transfers; the unit's own right, revision and receipt; its automations once, and none when the same press comes again (the hold is not passed a second time). A linked step of the unit's action cannot run: such an action is not ordinary.
- **Merge.** Both sides of a hold are refused in words, also among finished records that name the duplicate; the one that stays may have a unit.

## 2. The model
Mine, written apart: three records, three units, bookings with hand-over, Return and cancel, exchanges, merges, the customer's door, archives, links changed. Besides B1: no unit freed while a live record has it; every exchange leaves exactly the second one held; nobody is stuck by a hold. Early hand-over and a changed first hand-over move only times; no rule about who has a unit reads them.

## 3. SQL
- Compared by program with the last body up to 0259 (batch 260 adds none): `contact_decide` (0203) one line and its comment; `require_record_archivable` (0257) the seventh reason and the last refusal; `booking_move_open` (0205) the live bookings of the record. No clause is lost. Grants are the same: two functions for `north_star_runtime`, every other one revoked and granted to nobody.
- A live company: nothing is filled in. A unit already out has no hold until its record's next step. An exchange of such a unit moves no stage, as in batch 259: the second unit stands Available while it is out. Say it in the record.

## 4. Batch 259 at the merge
The approvals page takes goods first and warnings second, and every caller agrees. Exchange, stock pairing, booked numbers and early hand-over keep their code. I found nothing broken except B3.

## Controls
5,763 controls in the tree: each `original` occurs once. The five new ones and the two pointed anew take away what they name. Missing: B1, B2, and one for "refused where no action leads there".

## Join notes for BATCH-261 (on 260)
- **ONE-DOOR-1.** Bind what `stepDoes` answers AND which unit is meant (`unitNow`): an exchange between the asking and the approval changes the unit. `approvalStepsReadable` refuses a word it does not know, so teach it `keeps`.
- **GREEN-TAG-1.** Opening links go into `holdLinks` and into its SQL twin, now one function, `record_hold_link` (used by the customer's door and by the merge). Add the test that compares the two. An exchange for a unit that an opened record has: `exchangedLinks` reads `holdLinks`, so it follows.
- **FACTS-1.** `unitNow` inside `linkedIn` with `taking` false; its lines in `record-hold.ts` (`waitsHere` in `typeOf`, the ring) are added to `mutualWaits`, which answers a list.
- **STEPS-1.** Answers carry the link now. `typeOf` and `saySteps` still have to go through all steps; `#exchangeStage` reads the first link only; a cancel with several steps lets go once; `goesOn` and `letGo` become outcomes of its catalogue.
- **READ-RIGHT-1.** `booking-task.ts` `name()` uses `pinnedRecordReadQuery`; `readHolds` names holders by `readBackQueryId`: change both.
- Readers 176 to 178 are free in 260. Migrations: 260 ends at 0259, so 0260 and 0261 stand unless a later piece of 260 takes them; ten controls and `merge-live-bodies` move with them, with B3's seven.
- **HAS-NOW-1.** The one writer, the one reader and a rule per source can carry it, and B1's fix fits in them. Not without touching the table: a closed list of three sources, a required `relation_id`, one open row per holder, link and source, no end time. Each is a CHECK or a column, not a rebuild. "Has stood free since" must belong to the source.

## The record must say
B1's rule in one sentence (when a record's unit begins again with the link); that a unit out before the migration is exchanged without a stage; what a person does when no action leads to the stage; numbers 0260 and 0261, readers 176 to 178, the number of controls. "A step after an exchange still moves the unit the LINK names" and every "0237/0238" are out of date.

## Not verified
No PostgreSQL test, browser or build was run by me; B1's SQL half is read, not run. The lane's exchange and merge tests were read only. Its order test and its hold model did not finish on the busy laptop; its exchange page, live-body and census tests passed. Deadlocks between an exchange and a step on the same two units were not tried.
