# LINES-MOVE-1 — move chosen lines to another open record, or into a new one

Status: CODE FINAL (slice 1: split off, join, take back; waits for the code read. Slice 2 not begun)
CI tier: pending full
Branch `packet/LINES-MOVE-1` from `packet/BATCH-276` 0b441ccf4. Critical: stock held, bookings of cost, rights, company separation. No new role, permission, ledger role, account or tax rule. No question is open; two decisions of the lane stand below for the design read.
Two trades: a workshop's work orders (tasks with their parts and hours), a wholesaler's order lines moved onto a second delivery.

## Exists, and is reused
- A button with a review worked out by the server, a yes bound to what was read, and a receipt (`declareDocumentGeneration`, as START-UNDO-1's `takeBack`). No new kind of change: one more target.
- One commit through ordinary doors, records locked first and read again (`follows.together`, `lockFollows`, `asPart`).
- PARTS-BY-SECTION-1's one exception to "a link of a saved line is never set": only for a move the page's yes carries (`activeLineCostMove`), asking what an edit of the line asks.
- "Make ..." buttons with lines, one press for every linked record (`perLinked`), and the once-store `docgen_raised_records`.
- Costs of a section on a shared work order (`costFor`), hours of lines (LINE-HOST-1), holds by line (`line-stock-hold`).

## New
1. **`target.kind: 'moveLines'`** on a record type with lines: which line table is ticked; which other line tables go along and by which link of theirs to a ticked line (parts to their task); what both records must agree in (customer and currency always, and the links the owner names); the stages both must be in (`gate`); the fields a new record copies.
2. **The page:** tick lines; "Into": a new one, or an open one that agrees; the review says for every line what goes along, what stays and what stops it, with the reason; one yes. The same page offers "Take the last move back" while it can.
3. **The same line moves.** Its parent link changes and its ID stays, so plan, hours, notes and links go with it. A line hold keeps its row and changes its record: the sum of held stays. Totals of both records are worked out again.
4. **An open record as the place for "Make ..."** (`target.into` on a create button with lines): the new lines go into a chosen open record that agrees, each with its link back. With `perLinked`, one record for all or one each is chosen on the page.
5. **Refused, by line:** a running clock (names the person, to who may read it), billed or on a draft of a bill, signed, sent for a yes, a waiting slip, booked. A new line number is given where the number is taken.
6. **Stays:** a part of which anything was taken stays whole, with its hold and its cost, on the record that took it: a posting is never changed. The page says so.

## Doors and functions that change
`document-generation-schema.ts`, new `canonical-model/line-move.ts` (one check for Customize and compiler), `projections.ts` (surface reader 248), apply, draft, words and targets of Customize, its form; the gateway (`#invokeLineMove`, beside `#invokeTakeBack`); `docgen-capability-executor.ts` and new `lines-moved.ts` (plan, receipt); `prepareLinkSet` and `setRecordLink` (the parent of a line, only inside that yes); `line-stock-hold.ts` (a hold follows its line). Migration 0348: `lines_move_facts` (what stands on lines), `lines_moved_last` (the last move of a record), `staff_member_closed_part` and `staff_part_waits` with the new parts, closed.
Locks (ADR-0094 point 9): stock keys of all held items, the lines by ID, the company, both records by ID.

## Answers to the design read (REVISE at ff18849da; B1 to B8 and the rulings taken)
- **Two slices.** Slice 1: split off, join two records of one type, take back. Slice 2, after slice 1 is accepted: point 4 with "one for all or one each", the changed key of `docgen_raised_records`, and the cut of a partly delivered line.
- **B1.** 225.25 + 101.25 = 326.50 is PLANNED cost. Posted cost stays: 326.50 + 0.00; the page names what stays, to who may see costs. Where a stage keeps a plan, both records keep theirs anew in the same commit.
- **B2.** The new record is asked as if each line were added there, by the same functions, in the write: waiting slip, change approval, kept agreement, posted record, rules, largest number of lines, credit limit (not when the old record counted for the same customer already).
- **B3.** The place on the record must agree. A line that comes into a record that holds is held by `holdSavedLine`; the page says how many are short. Stock keys of all stock lines that move are locked first.
- **B4 (slice 1).** The record a button made stays made while a line that left it stands on another live record: `docgen_raised_over` is stated again, and the undo of the press names the other record.
- **B5.** Refused while a bill, drafted or issued, names the line's order or arrival line and the old record as cost. Ordered and not billed goes along.
- **B6.** Company, every customer, currency, place and every value the lines read must agree; an empty customer agrees with nothing. The lines are worked out again; an amount that would change refuses with both amounts.
- **B7.** The way back is the same move with the same checks, while the moved lines are untouched; changes elsewhere on the records do not stop it. A new record is archived if nothing else happened with it, else it stays and the page says so.
- **B8.** The rights: edit both records, edit each line table that moves, add a new one. A record of somebody else answers as unknown to who sees only own ones. A reason a person may not read is one neutral sentence. History names the other record only to who may read it.

## What a person sees
“Move chosen lines” on W-1: tick two of five tasks, “Into a new one”, W-2, Review: *“Confirm moves these 2 lines from W-1 to a new one, W-2, with what goes along, all of it or nothing”*, and for each line what goes along (*“Parts 1 Rod (2 held)”, “its hours”, “what is ordered for it”*) and what stays (*“1 taken, CAD 7.25, and 1 still held for it”*). One yes: 225.25 and 101.25. A line that cannot go has no box to tick and says why. “Take the last move back: 2 lines from W-2” stands in the same list.

## Decided here
- Both sides are one record type: a line belongs to one line table. Another type's lines come in by a "Make ..." button (point 4).
- A part of which some was taken is not cut in two; its open rest can still be taken where it is.
- A role kept to its own records and this button exclude each other in Customize, both ways: the rule of READ-SCOPE-1 for every button that makes a record. So nobody is told of another person's record here.
- The place on the two records always agrees, held or not: one rule, and no hold has to be let go first.

## Found by the tests and cured in this packet
- The lines were offered to who asked in the name of another company of theirs.
- A line with a running clock ended in an error for who may not read clocked time; it is one neutral sentence now.
- Customize named a link by its ID.

## Test it yourself
1. Customize, a record of yours with lines: “Move chosen lines of ...”, tick the stages, approve, activate.
2. Open such a record, More, “Move chosen lines”; tick two, choose “Into a new one”, name it, Review, Confirm.
3. Open both and look at their history; press the button again and choose “Take the last move back”.

## Tests
PostgreSQL: `lines-move` (7: planned cost, join, only alike, clock, the yes, no plain edit, a second delivery), `lines-move-made` (4: the once-store, the undo of a press, 108.00 and 120.00), `lines-move-stock` (7: 6 held before and after, taken stays, 3 of 4 free, place, waiting slip, a take and a receipt at once, kept plans 43.50 = 29.00 + 14.50), `lines-move-credit` (5: 1,051.25 refused, 950.00 stays, customer, currency, bills), `lines-move-agreed` (3), `lines-move-ordered` (3: 125.00 and the pump of 32.00), `lines-move-people` (10: two at once, a clock, way back, another company, rights one by one), `lines-move-clicks` (4, a real browser, also 390 wide). Unit: `line-move` (7).

## Controls: `test/evidence/LINES-MOVE-1.expected-red.json`, twelve
Money: `move-credit-asked`, `move-billed-line`, `move-ordered-billed`, `move-into-agreed`. Stock: `move-hold-follows`, `move-same-place`, `move-waiting-there`, `move-once-store`, `move-back-untouched`. Rights and company: `move-clock-told`, `move-own-company`, `move-no-customer`. Each was red for its own reason and green again after it.
Older ones pointed at the text as it stands: `credit-limit-line-back-not-asked`, `undo-own-right`, `undo-read-before-locks`, and 22 of the closed list from 0347 to 0348. None deleted.

## Gates in the sandbox
Green: types, eslint and prettier of every changed file, build, boundaries, both release checks, `regen-shared --check`, the expected-red list (7,974 entries), unit (8 groups with the walkthroughs and the compile time, 7,315 passing), compiler 241, integration 481, architecture 444. What these runs found was cured and its files run again, not the whole suites.
Not to be run here, red for that alone: four architecture tests that ask Docker itself, two that need a user who is not root.
PostgreSQL, one by one on the ordinary path: the eight files above, and as neighbours `start-undo`, `-people`, `-stock`, `docgen-raise`, `many-makers`, `-linked`, `sections-cancelled-again`, `line-stock`, `line-stock-hold`, `parts-by-section`, `-moved`, `cost-plan`, `made-plan`, `kept-records`, `credit-limit-agreed`, `-together`, `record-follows`, `-people`, `-steps`, `change-history`, `role-choices`, `staff-open-kinds`, `staff-finished-goods-closed`: green. The other PostgreSQL files, the browser suite of the web package and the agent suite were not run here.

## Where it meets its neighbours
LINES-FOLLOW-1 changes how a hold follows a lowered line: both write `line-stock-hold.ts`; this packet adds three functions and changes none. It also claims migration 0348 and states `staff_member_closed_part` again: one last text with both rows at the join. CLOCKS-1 changes sums of running clocks: a line with one does not move here. Provisional: migration 0348, surface reader 248, shards 675 to 682.

## Slice 2, not begun
“One for all or one each” with the changed key of `docgen_raised_records`, and the cut of a partly delivered line; only after slice 1 is accepted.

## Filed
- A hold keeps the name of the record that made it in its number.
