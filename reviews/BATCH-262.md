Verdict: REVISE
4b62de2376f73f23b1e65e37e4d652d1a5d62aba

Join review of batch 262 (BOOKING-EDGES-1 e471bc070, GREEN-TAG-1 7724d9f0e with its record d502ccb58, FACTS-1 a300525d5, STEPS-1 f3ceabec9) on packet/BATCH-261 98a3b7ed4. Read, plus pure functions run with node. No database, no test, no browser ran. There were no later commits when I finished.

## To repair (1 and 2 proven by running the functions, 3 by reading)

**1. HIGH. A step that leaves the linked record where it is can never be confirmed.**
`packages/postgres-provider/src/linked-step-runner.ts:1215` compares `entryOfOutcome(reviewed.expect)?.family` with the step's family. The review promises `move`, `alreadyMoved`, `notMoved`, and since BOOKING-EDGES-1 also `stillHeld`, `letGo`, `goesOn`. The step catalogue does not know the last three, so the answer is null and every press is refused as "changed; check and confirm again", for ever.
- Loader 1 is in repair for Job 1 and Job 2. "Return to service" on Job 1 says "Loader 1 stays In repair: Job 2 still holds it. Confirming finishes this record's step all the same". Confirm is refused each time. Job 1 can never be finished.
- A hire whose loader was moved on by hand meanwhile (`letGo`, `goesOn`) can never be ended.
- Merged without a conflict: STEPS-1's line replaced `isReviewedLinkedMove(reviewed) !== (step.operationKind === 'move')`, which was right for all six.
- Run: move, alreadyMoved, notMoved pass; stillHeld, letGo, goesOn are refused as stale.
- Smallest fix: take the family from the reviewed step itself (`isReviewedLinkedMove` gives move, `isReviewedLinkedAction` gives action, else booking) and compare that with `stepFamily(step)`. Add a unit test over EVERY value `expect` can have, and a control on this line. The booking-edges files that confirm such a press (holds, stages, own, check, customer, exchange-return) should be red now.

**2. MEDIUM. Two records that wait for each other for ever are accepted when the step on the unit is not the first move of the list.**
`packages/canonical-model/src/record-hold.ts:230` gives the pair check `steps[0]` only; `pairProblem` (:414) asks `move.step?.relationId === link`.
- "Finish" on a repair first moves the order, then brings the loader back. An earlier action of the repair waits until the loader is Available. No repair can ever be finished, and nobody is told when the design is saved.
- Run: unit step alone or first: refused, in the right words, by the compiler and by Customize. The same step second: accepted by both. Three good designs stay accepted.
- Smallest fix: `pairProblem` finds in `move.steps` the step over `link`, with its own `keeps`; `step` goes away. A step that may stay undone promises nothing. Unit test with the unit step second, and a control.

**3. MEDIUM. "Already open" when the opener's OWN step puts the unit in the stage that stops bookings.**
`packages/postgres-provider/src/opened-records.ts:351-356` takes over only what the opener let go of. The half of GREEN-TAG-1 where the step itself takes the unit out of booking is missing.
- Job 7 is open already for Loader 3 (planned, or made by a due service). A hand-made inspection's last action "Failed" moves Loader 3 from Available to In repair and opens a Job. With a new job, the job has the loader. With Job 7 open, the finished inspection keeps it and Job 7 gets nothing. The page says only "It opens no other Jobs record: Job 7 is open already".
- When Job 7 is done the loader "stays In repair: Inspection still holds it". The inspection has no action left; only archiving it frees the loader. The design's own sentence, "the Jobs record has it from then on", is then untrue.
- The same when the loader stands in repair already (both hold it), and for a step with "keeps".
- Smallest fix: in `takeOver` and in the words before the yes (`aheadOfOpening`), treat such a step as with a new job, unless a third record has the unit. If the open job has it already, only the opener lets go. The 'opened' branch of 0266 must then accept a hold the opener took in this same transaction. One PostgreSQL test and a control.
- If this is not small: refuse nothing, but say before the press who has the unit, and list it as a follow-up. Silence is the defect.

## The questions asked
1. **Take-over, the two cases it was built for:** right. A finished check without its own step, and a step that lets go, both pass the unit to the open record. Trap (a) (opener not finished, no step) and trap (b) (the open record has it already) write nothing. If somebody else has it, the page names them and SQL stands guard. Missing: defect 3.
2. **List with an opened record:** moves only run in one host transaction; a list with an engine action is refused by the form (both orders) and the compiler, in words. An exchange cannot be a step of a list (only Hand over and Return), refused in words; an exchange may open a record. After an exchange the step, the approval and the condition use the unit the record has NOW, asked again before writing.
3. **Last step over a link:** `stepOf` finds by step ID. A second move over one link, a hand-over after a move of the same record, and a move after an engine action are all refused, so "the first move over the link" is also the last word in `passedLinks`, `stagePutBy`, `holdLinks`. Not so for `typeOf`: defect 2.
4. **Migrations:** 0263 to 0268, no number twice, no older copy (0255, 0256, 0257, 0260 to 0263 of the pieces are gone), texts equal to the pieces' apart from numbers and the meant change in 0266. One `record_open_clocks`. 0264 restates `require_record_archivable` from the merge's body. **Readers:** 185 booking period, 186 condition, 187 keeps, 188 opened record, 189 own work, 190 record fact, 191 list; each once, all above 184, STEPS-1's last.
5. **Approval of a press:** binds each step of the list, what it does and the unit it is about now. "Not as approved" is refused in words. The approver must read every linked type of the list.
6. **Lost things:** no control of any parent is missing, no name twice, every `original` occurs exactly once, every kill file is in its test. No refusal lost except 1 and 2. The 16 kill names of the new packets that are not literal text are tests whose title is built from a parameter; I compared their form, not each run.
7. **`recorded`:** the walk, `openedStagesProblem`, `undecidedSteps` and `unnamedTakenTotal` judge only the change being saved. `stepListProblem` judges at every compile, and STEPS-1's record says so ("may only be loosened"); allowed by the note. **Locks:** existing line first, then header, in the list too; BLOCK-GAPS question 11 is corrected.

## Binding notes, the rest
Done: approver and unit after an exchange (4e04e6d44); `undeclared` and `whenRefused` both kept; `doneByOwnStep` ignores a step that may stay undone; "Cancel, then bill" refused; `keeps` on something that is no move refused; opening links in the hold rules and in SQL (`record_hold_link`, `record_hold_answered`), compared by a test; `unitNow` asked with `taking` false in FACTS-1's `linkedIn`; `mutualWaits` with a real hold; one comparison of the reviewed revision, both controls on it. Not needed: `giveBackAction` no longer exists. Owed: docs/execution/packets/BATCH-262.md; GREEN-TAG-1's record still says PARTIAL.

## Small points (not blocking)
- Older than the join (same in e471bc070): `linked-step-runner.ts:1531` writes nothing for a step that has nothing to do with bookings, also when the action cancels. A cancelled record with only such a step keeps a unit it had over another link, while the page says it lets go. Lists make this likelier. Fix: `if (now.does !== 'other' || cancels)`, let go once.
- Opening by a step takes the "already open" key AFTER the unit's row; the button takes the key first, then the row. "Not usable" and "Make job" at the same moment could stop each other: one is aborted and tried again, nothing wrong is written. Not proven.
- A request repeated after the taken-over job was closed could make a new job: the first run left no receipt of "none made".

## Notes for batch 263
- STEPS-2: a new outcome word goes into the catalogue AND the family check of defect 1 in one commit, held by the test over all values.
- STEPS-2, LINE-HOST-1: if a list may ever move one link twice, or hold an exchange, then `passedLinks`, `stagePutBy`, `holdLinks` and `pairProblem` must ask the LAST step over the link.
- HAS-NOW-1 reads who has what through `record_hold_counts` and `unitNow`, never through the link; one `record_open_clocks`.
- QUANTITY-1, LINE-HOST-1: a new way to open a record asks "already open" and gives an answer for the unit in all three cases (let go, own step, somebody else).
- Migrations from 0269, readers from 192.

## Not verified
Nothing ran against PostgreSQL or a browser. Defect 3, the two-person cases and the red booking-edges files are from reading. I did not run any control, check stored older releases by opening them, or compare the function order in the schema snapshots. Merged files were compared by lost lines and conflict diffs, not every line of each.
