# LINES-MOVE-1 — move chosen lines to another open record, or into a new one

Status: BUILDING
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

## Decided here
- Both sides are one record type: a line belongs to one line table. Another type's lines come in by a "Make ..." button (point 4).
- A part of which some was taken is not cut in two; its open rest can still be taken where it is.

## Where it meets its neighbours
LINES-FOLLOW-1 changes how a hold follows a lowered line: both write `line-stock-hold.ts`; this packet adds one function. CLOCKS-1 changes sums of running clocks: a line with one does not move here.
