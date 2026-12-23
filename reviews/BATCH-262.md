Verdict: ACCEPT
813d56cfaf62726fd7c7ad937757e0c6d4418ad5

Second join review of batch 262, on "fix(BATCH-262): join review done, code final". The first (REVISE at 4b62de237) is BATCH-262.r1.md. Judged: everything between the two commits, against the five points of BATCH-260-NOTES.md. Reading, plus pure functions run with node. No database, no test, no browser ran.

No silent defect of medium or higher severity is left. One small fault came in with repair 4 (point 1 below): it is loud, not silent, and worth curing if the code is opened again before the merge.

## The five points
1. **Every outcome can be confirmed. DONE.** `reviewedFamily` (`canonical-model/src/linked-step.ts:272`) reads the family from the reviewed step. Run for all 11 values of `expect`: six are a move, one an action, four a booking. A step of another family is still refused as stale. What really changed is still refused: the revision of each linked record before anything is written (`checkReviewedRevisions`), then the outcome, the unit and "others have it" again under its lock (`runLinkedMove`).
2. **The pair check. DONE.** `pairProblem` finds the step over the link anywhere in the list, with its own `keeps`. I made 4,000 designs by chance: unit step alone, first or second give the same answer each time; one step alone answers exactly as before the repair; the old code missed all 253 dead ones with the unit step second. It judges at every compile, not only the change being saved. That is right here: a list cannot be live before 262, and a single step is judged as before.
3. **The take-over. DONE.** The open job gets the unit from an opener whose own step puts it in the stopped stage. If the job has it already, only the opener lets go. A third record that has it keeps it, the opener keeps its own hold, and the page says so before the press. Nobody loses the unit and no second hold is written. An opener that goes on without a step on the unit keeps it. 0266 adds one way in (`record_hold_puts`, granted to nobody) and still asks for the same company, the same unit on both records, no third holder, and an opener that moved in this transaction.
4. **Cancel, and one lock order. DONE,** with small point 1. The key of a due job is taken before any row, in a step that opens (`beforeOpening`) and in a list (`stepKeyTexts`, the same text as the button's SQL). Order between keys: the button's docgen key first, then the due key, in the list too.
5. **Controls and titles.** 6,187 entries: no name twice, every `original` occurs exactly once, every kill file is in its test. All 16 controls new since 4b62de237 have a pattern and a full title. The 16 kills of BOOKING-EDGES-1 and GREEN-TAG-1 on titles built from a parameter are still to be run once on GitHub; the record's results are not filled in yet.

## Lost or loosened by the repair commits
Nothing found. `batch-262-open-job-takes-nothing` and `be-letting-go-writes-nothing` were pointed at the new text and still remove the same protection. `record-wait-truth` changed its own model for a step that may stay undone: right, such a step promises nothing. Batch 261 and 260 came in with a test file split in two; no control points at a title that moved. Shard lists: 151 and 150 numbers, none twice, under the limit of 250.

## Lists of one piece that do not know another's
The lane found two more itself, both right: the assistant's "take a step off" beside "take the opened record off", and `saySteps` beside a hand-over over the same link. Every place that names the outcomes of a move now knows all six. One is left: small point 2.

## Small points (not blocking)
1. **From repair 4: a cancelling list can be refused as "changed" while another record has the unit.** `runLinkedMove` lets go of EVERYTHING at the first move of a cancelling list, so a later step no longer sees that this record had the unit.
   - Example: "Write off" on Job 1 first closes the order, then moves Loader 1 from In repair to Waiting for parts (both stop bookings). Job 2 has Loader 1 too. The review says "stays In repair: Job 2 still holds it"; at the press the answer is "move", and it is refused as "changed; check and confirm again" until Job 2 lets go. Run: review `stillHeld`, press `move`. To Available instead of a stopped stage both say `stillHeld`: fine.
   - By reading, the same after an exchange whose booking was then cancelled: the later step would look at the loader first signed for.
   - Nothing wrong is written, and finishing Job 2 first is a way out. Before the repair it happened only where the first step was itself about a unit.
   - Fix: each step lets go over its own link; what is left is let go once, after the last move of the list. Test: a cancelling list, the unit step second, between two stopped stages, a second job on the unit.
2. **`WORDED` in `packages/runtime/src/opened-record-run.ts:229` does not know `MODULE_METER_READING_REFUSED`** (SERVICE-DUE-1). A Return that opens a check with a lower reading is refused whole, and the page shows the meter's sentence, but not "Return was not recorded, because it also opens a Check". Add the code. The test this note asked for ("a lower reading in a check opened by a Return") does not exist; my first review missed that.
3. **A third record has the unit and the opener is finished:** the opener keeps a hold that only archiving ends. It is said before the press, as ruled. Better later (TAKE-OVER-2): a finished opener lets go, since another record has the unit.
4. `record_hold_puts` asks what the action is designed to do, not whether the step was done now. The program asks for the real stage first, so nothing follows from it today.
5. The record still has its open places (`@@GATES@@`, `@@RED@@`, `@@SHARDS@@`, `@@NOT@@`, `@@261@@`).

## Notes for batch 263
Those of BATCH-262.r1.md stand. New: a code of refusal that carries a sentence goes into `WORDED`, `refusalForMoveCode` and the page's list in one commit; a cancelling list lets go last.

## Not verified
Nothing ran against PostgreSQL or a browser: the take-over, the lock test with two connections, the cancelled rent and 0266 are judged from the code. I ran no control and no test file, opened no older stored release, and did not compare the function order in the schema snapshot. The exchange half of small point 1 is from reading.
