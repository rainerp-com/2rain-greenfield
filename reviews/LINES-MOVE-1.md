Verdict: REVISE
ff18849da948d1a0cce9a43202674480c287c43f

Design read of `docs/execution/packets/LINES-MOVE-1.md`, against the code of its base 0b441ccf4. Reading only, nothing run. All names and amounts are invented.

**The frame is right and stays:** the same line moves (its ID stays, so hours, notes, bills and orders that name it still find it), one more target of the existing button, one commit, read again under locks, nothing posted. It is general (two trades, one block) and needs no new role, permission, ledger role, account or tax rule. Eight points must stand in the design before the code they touch. Most are one sentence and one call of something that exists.

## Blocking

**B1. The cost figure of the brief cannot come out for posted cost, and the kept plan counts twice.** A taken part is always in the books of the record that took it (`cost_object_record_id`, immutable) and hours on a line have no cost (LINE-HOST-1). So with 326.50 posted on WO-1, 101.25 of it for the two tasks, the books say 326.50 and 0.00 after the move, never 225.25 and 101.25.
The plan has the opposite fault: `cost_plans` keeps 326.50 for WO-1 at its opening and never changes it; WO-2 opens and keeps 101.25. Planned together: 427.75, and WO-1 looks 101.25 cheaper than planned.
*Cure.* Say which figure is which: posted cost stays, 326.50 + 0.00 = 326.50, and the page says before the yes "CAD 101.25 these tasks have cost stays on WO-1". What is still planned goes: 225.25 + 101.25 = 326.50. Where lines name a section or an extra (`costFor`), its own cost is the same before and after. In a stage that keeps a plan, call `cost_plan_keep` for both records in the same commit (it already keeps later plans beside the first), and name the move as the reason.

**B2. The record the lines go INTO is asked nothing.** The design reuses "what an edit of the line asks". Each of those checks finds the record through the line's STORED link, so it asks the old one only: `requireNotKept`, `requireNothingWaiting`, `gateChangeApproval`, the parent guards. The credit limit is not asked at all: `lineChange` returns null for a changed link. The largest number of lines is counted only for a new line.
Three silent cases: (a) O-1 is a draft and does not count, O-2 is confirmed; the customer owes 950.00 of 1,000.00; a line of 101.25 goes into O-2 and nobody is asked: 1,051.25. (b) The target is a section agreed at 10,000.00 while its job is agreed; it becomes 10,101.25. (c) A slip of the target waits; its lines change under it. The same for a target that is signed, sent for a yes or billed.
*Cure.* One rule: the old record is asked as if the line were removed, the new one as if the line were added there, by the same functions, in the yes and under the locks. They take the record of a new line from `relations` already, so no second set of checks. The credit limit is asked of both together, after the old record has let go: between two confirmed orders nothing rises, 950.00 stays 950.00. "Refused, by line" becomes "by line, and by either record".

**B3. A hold that changes only its record can stand at the wrong place, or be missing.** (a) The place of a line may stand on its record (`host.location.on: 'header'`). WO-1 takes from Shelf A, WO-2 from Shelf B; 4 hoses held at A. After the move 4 are taken at B; a hold is relieved only for the same line, item AND place, so 4 stay held at A for nothing: of 10 there, 6 are free instead of 10. Changing the place of a record that holds is refused today; this is a way round it. (b) WO-1 is a draft and holds nothing, WO-2 is approved and holds: the line needs 4 there, as a line saved there would (`holdSavedLine`), and its stock key must be locked BEFORE the rows. The design locks "all held items" only, so a receipt and a move can circle.
*Cure.* The place must agree when anything is held, else the line is refused with both places named. A line that comes into a record that holds is held by `holdSavedLine`, and the page says how many are short. Stock keys: of every stock line that moves, held or not, at its old and its new place.

**B4. "Make ... into an open record" does not fit the once-store, and a moved line can be made twice.** `docgen_raised_records` has the primary key (tenant, environment, target record): one row for each record made. Three sections into one work order, or an extra into WO-1 that a section made, is a second row for the same target: refused as "already raised". Left out instead, the extra is made again tomorrow: its 101.25 of tasks twice.
And the store follows records, not lines: section Gate made WO-1 with 5 tasks, 2 go to WO-2, WO-1 is cancelled. 0308 sets Gate free, "Make work order" works again, and the 2 tasks stand on WO-2 and on WO-3. The total "made from this section" loses WO-2 as well (326.50 becomes 225.25). "Undo this start" looks at the lines WO-1 has NOW (`linesOf`), so it may call WO-1 off and leave the two behind.
*Cure.* Name the change of the store in migration 0348: its key also holds the source, and the functions that let go, restore and list are stated again from their last text (0308, 0274, 0340). When lines of a made record move, the record they went to answers for the same source too: the source is free only when none of them stands, totals count each record once, and the undo of the first press refuses, naming WO-2. If that is too much for this packet, point 4 goes into one of its own, and a line whose record was made by a button is refused here in words.

**B5. A line that something was ordered for.** The design has no word on it. The order's line names the line and goes along; a bill names the RECORD as its cost and does not.
(a) Outside work, 10 at 12.00 for a line of WO-1, 5 billed at 13.00 with WO-1 as their cost: posted 65.00, ordered 60.00, together 125.00. After the move the bill counts for another record (`forRecord`), so WO-2 shows 120.00 ordered beside 65.00 posted on WO-1: 185.00.
(b) A pump of 32.00 ordered for the line, a draft bill that names the order line and WO-1. Today Issue refuses it as a second cost (`costedTwice`). After the move the line's record is WO-2, the check finds nothing: 32.00 on WO-1 from the bill and 32.00 on WO-2 from the take.
*Cure.* A line for which a bill, drafted or issued and not void, names its order or arrival line AND the old record as cost does not move; the page names the bill to who may read it. Ordered and not billed goes along, and the page says so. A line the supplier delivers straight to the customer moves only where both records have the same delivery address.

**B6. Customer and currency are not all that must agree.** (a) The company is not named; say it: same company, asked again in the write, and another company's record answers as an unknown one. (b) A line may keep an amount worked out from its record (`headerDependents`): O-1 gives 10 %, so a line of 120.00 is stored as 108.00; O-2 gives none. A changed link works nothing out again: O-2 shows 108.00 until somebody edits the line, then 120.00. (c) One record without a customer: empty is not "the same".
*Cure.* The compiler adds to the owner's list every value of the record its lines read, and the place (B3). Any difference refuses, naming the value and both sides. Two empty values agree only for a link the owner names, never for the customer.

**B7. "Take the last move back while it can" does not say when it can.** WO-2 took 3 parts for a moved line at 7.25: 21.75 is booked there. Taken back, the line stands on WO-1 and its cost on WO-2.
*Cure.* The way back is the same move in the other direction, with all checks of B2 to B6 for both records, and only while the moved lines, and what went along, are untouched since: the facts of `press_touched`, asked for the lines of that move by its own transaction. Changes elsewhere on the two records do not stop it. A new record is called off only if nothing else stands in it, by its own ordinary action; else it stays and the page says so. Lines that have moved on since go back by their own last move first. The kept place in the waiting line and the hold go back with them.

**B8. Rights are not written down.** *Cure, four sentences.* The yes asks, in the record's company, the right to edit BOTH records and each line table that goes along, and to create for a new one. Who sees only own records: another person's WO-2 answers as one that does not exist, also when its ID is sent by hand. A reason that rests on something a person may not read (a bill, a hold, a slip, a person on a clock) is one neutral sentence; the line still does not move. The history of WO-1 names WO-2 only to who may read WO-2. The assistant, an import, the API and a workflow are refused.

## The two decisions, ruled
- **One record type on both sides:** yes.
- **A part of which some was taken is not cut in two:** yes for this packet; nothing is lost and no price is rounded. Condition: the page gives it in figures. Of 4 brackets 1 is taken: "1 taken, CAD 7.25, and 3 still held stay on WO-1", and that finishing or cancelling WO-1 lets those 3 go, while the task stands on WO-2. The brief wants the open rest to go along, and a wholesaler wants just that (10 ordered, 4 delivered, 6 onto the second delivery): the cut is owed as a packet of its own, and the orchestrator should know that this trade is served only for lines not yet delivered in part.

## Silent today: no test would turn red
B2 (all three cases), B3 (a), B4 (the second work order), B5 (b), B6 (b), and a part that stays on WO-1 while its link names a task that is now on WO-2: say that it is allowed, that WO-1 can still be saved, and that both pages name the other record.

## Tests owed, figures by hand (PostgreSQL)
1. 5 tasks, 326.50: all posted, then only planned, then planned with a kept plan: B1's figures; account balances and number of entries unchanged; with `costFor`, the section's cost unchanged.
2. Held before and after: 4 + 2 = 6 on two records, free the same; the move into a holding record with 3 of 4 free: held 3, short 1; two places: refused.
3. Credit limit 1,000.00 with 950.00 owed and 101.25 moved from draft to confirmed: refused; between two confirmed ones: allowed, still 950.00.
4. An agreed target and an agreed source; a signed, a waiting, a billed target; a line on a draft bill where the bill button's lock says "issued" only, and where it has no lock: refused each time.
5. The once-store: three sections into one order, press again, move two lines, cancel the first order, press again; the undo of the first press.
6. Ordered cost 125.00 and the pump of 32.00, each before and after.
7. Two connections: A to B against B to A; a move against a receipt, a take, a clock-in, an Approve and an Issue, both orders of arrival; the same line ticked by two people. One wins, the other reads "changed", no deadlock is shown to a person.
8. Two companies with the same IDs; two currencies; two customers; one empty customer; an own-records role; a role that edits tasks but not parts.
9. The way back: untouched; after a take, a clock, a bill, a second move; a new record with one more line of its own.
10. A company without the block: the same release bytes, the same refusals.
Controls: one for each of B2 to B8 in stock, money, rights and company separation, none elsewhere.

## Filed (no round)
- Hours always go along: nothing is posted for hours on a line, so no closed month is touched. Say it on the page and in the record.
- Lock both records as strongly as the totals need; today's line move takes FOR SHARE first and then more, which is the known deadlock of two moves on one record. Button keys come before rows.
- LINES-FOLLOW-1 also claims migration 0348 and restates `staff_member_closed_part`: one last text at the join.
- A hold keeps the old record's name in its number: say "came from WO-1". A line keeps its place among waiting lines (the moment it was made): one test.
