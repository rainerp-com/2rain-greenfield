# LINES-MOVE-1 — move chosen lines to another open record, or into a new one

Status: BUILT (slice 1; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/LINES-MOVE-1` from `packet/BATCH-276` 0b441ccf4. Critical: stock held, bookings of cost, rights, company separation. No new role, permission, ledger role, account or tax rule. No question is open.
**A partly delivered line stays where it is.** It is not cut in two: its open rest cannot be moved onto a second delivery yet. That is slice 2, which waits for the next batch.
Two trades: a workshop's work orders (tasks with their parts and hours), a wholesaler's order lines moved onto a second delivery.

## Exists, and is reused
- A button with a review worked out by the server, a yes bound to what was read, and a receipt (`declareDocumentGeneration`, as START-UNDO-1's `takeBack`). No new kind of change: one more target.
- One commit through ordinary doors, records locked first and read again (`follows.together`, `lockFollows`, `asPart`).
- PARTS-BY-SECTION-1's one exception to "a link of a saved line is never set": only for a move the page's yes carries (`activeLineCostMove`), asking what an edit of the line asks.
- "Make ..." buttons with lines, one press for every linked record (`perLinked`), and the once-store `docgen_raised_records`. Costs of a section on a shared work order (`costFor`), hours of lines (LINE-HOST-1), holds by line (`line-stock-hold`).

## New
1. **`target.kind: 'moveLines'`** on a record type with lines: which line table is ticked; which other line tables go along and by which link of theirs to a ticked line (parts to their task); what both records must agree in (customer and currency always, and the links the owner names); the stages both must be in (`gate`); the fields a new record copies.
2. **The page:** tick lines; "Into": a new one, or an open one that agrees; the review says for every line what goes along, what stays and what stops it, with the reason; one yes. The same page offers "Take the last move back" while it can.
3. **The same line moves.** Its parent link changes and its ID stays, so plan, hours, notes and links go with it. A line hold keeps its row and changes its record: the sum of held stays. Totals of both records are worked out again.
4. (Slice 2, not built.) **An open record as the place for "Make ..."** (`target.into` on a create button with lines): the new lines go into a chosen open record that agrees, each with its link back. With `perLinked`, one record for all or one each is chosen on the page.
5. **Refused, by line:** a running clock (names the person, to who may read it), billed or on a draft of a bill, signed, sent for a yes, a waiting slip, booked. A new line number is given where the number is taken.
6. **Stays:** a part of which anything was taken stays whole, with its hold and its cost, on the record that took it: a posting is never changed. The page says so.

## Doors and functions that change
`document-generation-schema.ts`, new `canonical-model/line-move.ts` (one check for Customize and compiler), `projections.ts` (surface reader 248), apply, draft, words and targets of Customize, its form; the gateway (`#invokeLineMove`, beside `#invokeTakeBack`); `docgen-capability-executor.ts` and new `lines-moved.ts` (plan, receipt); `prepareLinkSet` and `setRecordLink` (the parent of a line, only inside that yes); `line-stock-hold.ts` (a hold follows its line). Migration 0348: `lines_move_facts` (what stands on lines), `lines_moved_last` (the last move of a record), `staff_member_closed_part` and `staff_part_waits` with the new parts, closed.
Locks (ADR-0094 point 9): stock keys of all held items, the lines by ID, the company, both records by ID.

## Design read (REVISE at ff18849da): B1 to B8 taken
Planned cost moves, posted cost stays (326.50 + 0.00); the new record is asked as if each line were added there; the place always agrees; a record a button made keeps its source while its lines stand elsewhere; a line stays once a bill names its order and the old record; the rights are those of the edits.

## Code review of slice 1: REVISE at f7f6851e5, ACCEPT at dcb424926 (`origin/claude/review-LINES-MOVE-1`, e112a282f)
1. **Billed twice.** A line that a button drafted stays on its bill: of 800.00, 300.00 does not go to a second draft. A bill's stage was not known to this button at all, so on a bill it always refused; now lines typed by hand move between drafts.
2. **Made twice.** A line from which a record was made stays while that record stands: 5 tasks bought for 326.50, before and after. A cancelled one lets it go, and it is made once where it stands.
3. **Held.** The receipt keeps what was held before. Back in a record that does not hold, what the move added is let go: 0 held and 3 free, 3 and 0, 0 and 3; the page says so before the yes. In a new draft a hold is one of a saved line: 4 held, not 10, and the line can be edited; back in the old record it is the action's again.
4. **Kept plan.** 43.50, 29.00, 43.50 from the page of either record; the archived one gets none. Pressed on the page of the new record the way back failed as a whole before, because that record was archived first; cured.
5. **Archiving.** The new record stays, and the page says so, while a clock, a bill, a booking, something made from it, or any live record or line that names it (freight of 40.00) stands on it.
6. **Over 500 lines** of any table that goes along: refused in the offer, the plan and the way back.
7. **The way back** asks customer, currency, place and the rest again: “One of the two records has moved on since.” The one correction of the second read: no customer on both is alike when the move made the new record, so such a split goes back (326.50 again).
8. **Locks.** The series of a new numbered record is taken after the company and before the rows (`stepKeyTexts`).
**Ruling, agreed total:** while a price is agreed for all of a record (a line billed in shares), neither that line nor one it covers goes. The lane adds: none comes in either, for it would never be billed and could not be taken back.

## What a person sees
“Move chosen lines” on W-1: tick two of five tasks, “Into a new one”, W-2, Review: *“Confirm moves these 2 lines from W-1 to a new one, W-2, with what goes along, all of it or nothing”*, and for each line what goes along (*“Parts 1 Rod (2 held)”, “its hours”, “what is ordered for it”*) and what stays (*“1 taken, CAD 7.25, and 1 still held for it”*). One yes: 225.25 and 101.25. A line that cannot go has no box to tick and says why. “Take the last move back: 2 lines from W-2” stands in the same list.

## Decided here
- Both sides are one record type: a line belongs to one line table. Another type's lines come in by a "Make ..." button (point 4).
- A role kept to its own records and this button exclude each other in Customize, both ways: the rule of READ-SCOPE-1 for every button that makes a record. So nobody is told of another person's record here.
- The place on the two records always agrees, held or not: one rule, and no hold has to be let go first.

## Test it yourself
1. Customize, a record of yours with lines: “Move chosen lines of ...”, tick the stages, approve, activate.
2. Open such a record, More, “Move chosen lines”; tick two, choose “Into a new one”, name it, Review, Confirm.
3. Open both and look at their history; press the button again and choose “Take the last move back”.

## Tests
PostgreSQL, subtests: `lines-move` 7, `lines-move-made` 4, `lines-move-stock` 7, `lines-move-credit` 6 (1,051.25 refused; bills of 800.00), `lines-move-agreed` 3, `lines-move-ordered` 3, `lines-move-people` 10, `lines-move-clicks` 4 (a real browser, also 390 wide), and for the review `lines-move-holds` 2 (point 3), `lines-move-stands` 7 (points 2, 5, 6, 7 with its correction, 8), `lines-move-price` 4 (150.00 agreed). Point 1 stands in `-credit`, point 4 in `-stock`. Unit: `line-move` 7.

## Controls: `test/evidence/LINES-MOVE-1.expected-red.json`, eighteen
Money: `move-credit-asked`, `move-billed-line`, `move-ordered-billed`, `move-into-agreed`, and new `move-drafted-bill-line`, `move-made-from-line`, `move-agreed-price`. Stock: `move-hold-follows`, `move-same-place`, `move-waiting-there`, `move-once-store`, `move-back-untouched`, and new `move-draft-does-not-hold`, `move-back-lets-go`, `move-back-same-customer`. Rights and company: `move-clock-told`, `move-own-company`, `move-no-customer`.
Run in this round, each red for its own reason and green after it: the six new ones and `move-hold-follows`, whose text changed. The other eleven were red in slice 1; they were not run again. Older ones pointed at the text as it stands: `credit-limit-line-back-not-asked`, `undo-own-right`, `undo-read-before-locks`, and 22 of the closed list. None deleted.

## Gates in the sandbox, on dcb424926
After the correction (three lines in `backProblem`) again: types, eslint, `lines-move`, `-people`, `-stands`, `-credit`, the control `move-back-same-customer`.
Green: types, eslint and prettier of changed files, build, boundaries, both release checks, `regen-shared --check`, the expected-red list (7,980 entries), the schema picture made anew, integration 484, compiler 241, unit in 9 groups 7,348.
Seen red on the way: five tests that need the pinned Node 22.22.2 or a committed tree (green with both); three of `fab-project-discovery` over a time limit on the loaded machine (56 of 56 alone); `link-set-dependents`, where slice 1 had not pinned its two line tables (pinned).
Not to be run here, 6 of 457 architecture tests. Real Docker: “matrix pre-lock guard sweeps a planted stale PostgreSQL container”, “... does not touch a concurrent lane container”, “matrix refuses to start when a recent planted container remains ...”, “matrix lock and legacy-process waits fail busy ...”. A user who is not root: “the matrix refuses to run when it cannot record its lease”, “the wrapper refuses when it cannot record its own lease”.
PostgreSQL, all green: the eleven files above, and as neighbours `start-undo`, `-people`, `-stock`, `docgen-raise`, `many-makers`, `-linked`, `line-stock`, `line-stock-hold`, `parts-by-section`, `-moved`, `cost-plan`, `made-plan`, `record-follows`, `-people`, `-steps`, `-doors`, `step-edges`, `-locks`, `waiting-stock`, `-declined`, `-races`, `credit-limit-agreed`, `billed-stands`, `billed-shares`, `own-numbering`, `staff-open-kinds`, `change-history`. The other PostgreSQL files, the browser suite of the web package and the agent suite were not run here.

## Where it meets its neighbours
LINES-FOLLOW-1 changes how a hold follows a lowered line: both write `line-stock-hold.ts`; this packet adds functions and changes none. It also claims migration 0348 and states `staff_member_closed_part` again: one last text with both rows at the join. CLOCKS-1 changes sums of running clocks: a line with one does not move here. Provisional: migration 0348, surface reader 248, shards 675 to 685. The review's join notes for 277, 278, STAGE-BILLS-1 (its agreed total: use `still` in `lines-moved.ts`), LINES-FOLLOW-1 (a released hold does not move), CLOCKS-1 and RENT-STOPS-1 (keys in `step-locks.ts`) stand in `reviews/LINES-MOVE-1.md`.

## Slice 2, not begun (ruled: the next batch)
“One for all or one each” with the changed key of `docgen_raised_records`, and the cut of a partly delivered line.

## Filed
- A hold keeps the name of the record that made it in its number.
- A cancelled booking still counts as booked. “A new one” is offered though its first stage is not ticked; then there is no way back. “Make” that copies all lines may copy a moved one again on the other record.
- A held line that comes into a record whose approval was declined keeps the later approval from holding the other lines of it again (rule C).
- A cancelled record that was made from a line and is brought back after the line moved and was made again stands beside the new one.
- A yes sent twice for a way back from the page of the new record is answered with an error the second time; it was done once.
- Whether the new record is archived is not part of the yes to a way back: a clock started in between changes it without “read again”. A single hold of an action whose stage does not hold comes back as a saved line's hold, same quantity.
