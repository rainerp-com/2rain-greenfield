Verdict: ACCEPT
b6f8fcf4b8212f0044874df9efd5928405d9a027

Code review, round 1, by reading only, against packet/BATCH-263 (088454c48). No silent defect of medium or higher severity found. Two controls look unable to go red and must be repaired in the lane's controls step, before the join (section 2).

## 1. What I followed to its end, and it holds
- **One line, two types of invoice.** 0273 is 0262's function byte for byte plus one block (compared). Every whole line takes 0262's lock per source line before any row is touched, and the new check reads after that lock, so two types at once give one bill. Withdrawn rows are released first, so moving a line from a removed draft works. Void frees it.
- **What the rule does not touch:** claims by quantity (`quantity_line_id`), clocked time (`entries`), credit notes and rate-plan billing (neither sets `consumeOnce`). Collected records are never line tables, and Customize already refuses a record type that is both collected and billed. So I found no legitimate bill of today that it refuses, except the second type on one table, which is the ruling.
- **No line is locked away.** A removed draft of the other type, or a line taken off it, is released by the next press. After a credit note the bill still holds the line, on another type too; the way out is to void it. That is today's rule within one type.
- **Two tables, one draft.** Keys name the table, so neither button sees the other's rows. The shared draft key is taken after the button's own key by lines, taken goods and time. In a list "bill" sorts before "draft", and taken goods and time cannot be steps, so I see no crossed order.
- **Two records for one source.** `*` stands for every button of the linked record, both ways, in the press, in `docgen_record_raised` and in the restore. The lock text equals the one the press takes. Rows without a table refuse for their own button, and for all when that button is gone. An older runtime sees the `*` row as an ordinary one and refuses.
- **The press for linked records:** keys of the project and the linked records in one sorted order, then rows FOR SHARE, then read again. The limit of 50 counts what will be made. All or none is one transaction. The same press again answers from its own key, also after a phase left the stage. The Task works the list out again at Confirm and shows a new review when it differs.
- **Rights:** both new readers are fenced to tenant and environment and granted to the runtime role only. No new right kind, account, tax or setting. Unseen records are a number, never a name.
- **An app without it:** first button IDs unchanged; reader 199 only with `perLinked`; no release digest file changed in the diff. Two runtime differences remain, see 3b and the sentence about another type.
- **The design read's five points are built:** 1 (`*`), 2 (rule in the store and in the restore), 3 (link back required), 4 (database, Customize and the press), 5 (50 of what will be made, 500 read). Of the smaller ones 6, 8 and 9 are built and tested. 7 is one sorted order instead of "project first", which is as good.
- **EVERY-LINKED-1 can build on it.** Its branch already does: 0274 leaves shares out of `open_item_billed_twice` and keeps the block.

## 2. Controls: repair before the join
All 11 `original` texts stand exactly once. Re-pointed older controls keep their mutation, and none is left on a replaced function. But:
- **mm-stage-left-meanwhile** very likely survives. `holdLinkedRows` first joins on (id, revision); a phase that is dropped has a new revision, so the row count already refuses before the mutated line. The second reading alone guards something else: a job made BY HAND for the phase after the plan (the phase's revision does not move). Add that test and let the control kill it, or mutate the revision join.
- **mm-other-company-made** very likely survives. With `own` always true, `readRecordLabels` still asks in the pressed record's company, finds nothing, and the record is counted as unseen all the same. Mutate both guards, or test `linkedRows` directly.
- Both have `"expected": "x"`, which matches almost any failure text. State the real sentence.
- No control yet for: the restore under `*`, the same press again, all or none. The brief asks for one per claim.

## 3. Not blocking
a. **A button without lines, later with lines.** `''` and a table count as different things. A header-only button raised one record from each of 100 orders; it is rolled back and declared again with "copy lines", and gets the same ID: every order can be raised once more, where today it says "already raised one". Also, Customize refuses a no-table button beside a table button but allows the reverse order, against the design's sentence. Decide it: either `''` stands for every button like `*`, or say in the record that the two are different things.
b. **Growing cost.** `heldByOtherTypes` reads every line of this table the company ever billed, each with its credits, on every press, also in an app with one invoice type. Ask by source line (the index on `sources` exists), or by one prefix per other type that includes the record.
c. **Two drafts from before the migration.** If a line stands on two DRAFTS already, both can still be issued after the upgrade: 270.00 posted twice. This follows the ruling (old bills stay), and `open_item_billed_twice` lists them, but only a press says it. Let the join note tell someone to run that read once after installing.
d. `linkedRows` stops at 501 BEFORE rows known only to the store are left out. With more than 500 candidates whose jobs lost their link back, the press could make some and leave out others without a word. Refuse on the number read, not on the number left.
e. A draft on an invoice type the application no longer has (after a rollback) holds its lines, and the sentence names no way out. Going forward again is the way; say so.
f. A job made by hand in the same instant, after the second reading, can stand beside the pressed one. Say it in the record.
g. The test for older rows sets NULL by hand. A real older release is not exercised.
h. The packet record still says migration 0292 and "in progress", and does not yet say why an older runtime may serve (a) (point 11).

## 4. Join notes
Migrations 0272 and 0273, reader 199, shard 302 and CLASSIFIED 1819 will move. 0274 of EVERY-LINKED-1 replaces both functions of 0273: join this packet first, and re-point `mm-line-on-two-types`, `taken-returned-then-shipped-again` and `taken-billed-other-way` to the last definition then. Any other packet that replaces `open_item_supply_lines` must carry the new block.

## 5. Not verified
Nothing was run: no test, control, digest, browser click or timing (fifty in under 20 s is the test's claim). "Very likely survives" in section 2 is from reading. The form and assistant code was read only in its diff.
