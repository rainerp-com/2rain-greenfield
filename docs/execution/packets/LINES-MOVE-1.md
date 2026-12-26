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

## Decided here
- Both sides are one record type: a line belongs to one line table. Another type's lines come in by a "Make ..." button (point 4).
- A part of which some was taken is not cut in two; its open rest can still be taken where it is.

## Where it meets its neighbours
LINES-FOLLOW-1 changes how a hold follows a lowered line: both write `line-stock-hold.ts`; this packet adds one function. CLOCKS-1 changes sums of running clocks: a line with one does not move here.
