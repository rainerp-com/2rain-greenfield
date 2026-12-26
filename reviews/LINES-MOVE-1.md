Verdict: REVISE
f7f6851e56715213f4df98f1db8ba1254df038fa

Slice 1 (split off, join, take back), the one full code review. Read only, nothing was run: the lane's own green runs are its claim, not mine. The shape is right and stays: the same line moves by its own edit, both records in one commit. Eight points, each a small cure; no new role, right, ledger role, account or tax rule is needed.

## Blocking
**1. A line that a bill button drafted can move from one draft bill to another, and is billed twice.** The block is offered on every custom record type with editable lines, so on invoices and bills too. `lines_move_facts` looks for the line among the *sources* of a bill, never as the bill's own line (`open_item_supplied_lines.line_id`, whose `item_id` never changes).
Example: draft I-1 bills W-1's tasks, 500.00 and 300.00. The 300.00 line is moved to draft I-2 of the same customer and I-2 is issued: it finds nothing supplied and takes the line as typed by hand. The row still says "drafted on I-1", so I-1 cannot be issued, and the next "Bill" on W-1 drafts 300.00 again. The customer gets 1,100.00 for 800.00.
Cure: one more `billed` fact where a live supplied row's `line_id` is the asked line. Such a line stays.

**2. "One for each line": what was made from a line is made again after it moved.** The store's key is record and line; W-2 asks with its own ID. No fact of this block sees it (0340's `made` does).
Example: W-1 made one purchase order for each of its 5 tasks. Two tasks (225.25 stays, 101.25 goes) move to W-2; the same button there makes two more orders: 101.25 bought twice. A take back does not see a record made since either.
Cure: a fact `made` for a line that is `source_line_id` of a live raised record (not released, not over); the line stays, by name.

**3. Held stock: the way back is not "as before", and a draft begins to hold.**
(a) Quote E-2 (stage does not hold) needs 4 hoses, 3 are free. Moved to E-1 (holds): 3 held. Taken back: `holdsFollowLine` carries the 3 to the quote. Before 0 held, 3 free; after 3 held, 0 free; the next job gets none.
(b) Split a line with 4 held off an approved W-1: the new record starts in Draft, the hold keeps "placed by an action", and `holdsForSavedLines` is true for a record with any such hold. From then on every line saved in that draft holds: a line of 6 takes 6 off the shelf. And the moved line cannot be edited there ("Release the hold"), while a draft has nothing that releases.
Cure: where the record it goes to does not stand where it holds, the hold goes along with the reason of a saved line (sum 4 = 0 + 4, nothing spreads); keep in the receipt what was held before, and on the way back let go what the move itself added.

**4. Taken back from the new record, the kept plan is the wrong one's.** `recordLineMove` skips `to` when a record is archived; pressed on W-2, `to` is W-1 and `recordId` the archived one.
Example: W-1 planned 43.50, after the move 29.00. Back pressed on W-1: 43.50. Back pressed on W-2: W-1's last kept plan stays 29.00 with lines of 43.50, and archived W-2 gets a plan of 0.00.
Cure: skip exactly `plan.retire.recordId`.

**5. The new record is archived although something stands on the record itself.** `onlyForThem` asks its lines and its revision; clocks, costs and made records change neither, and archiving refuses bookings only.
Example: Ben is clocked in on W-2 itself, and freight of 40.00 names W-2 as its cost. Anna takes the move back: W-2 is archived with a running clock and 40.00 that no open job carries.
Cure: archive only when W-2 has no fact of its own (they are read already), nothing made from it and no cost naming it; else it stays, and the page says so. That branch exists.

**6. A line that goes along is left behind in silence above 500.** Each table is read up to 501 rows; only the ticked table is refused above 500. Part 550 of a ticked task stays on W-1 with its hold and names a task of W-2; both the plan and the second reading agree.
Cure: the same refusal for every table that goes along, in the offer, the plan and the way back (this also keeps below the 2,000 of the facts).

**7. The way back does not ask whether the two records still agree.** `planBack` checks stage, lines and facts, not customer, currency or place.
Example: W-1 (Nord) sends 300.00 to W-2 (Nord). The office then gives the draft W-1 to customer Süd. "Take back" puts Nord's 300.00 on Süd's order. By hand the same move is refused.
Cure: the check of the move (`agreeing`, empty never equal) in `backProblem`; else "One of the two records has moved on since."

**8. The new record's number is taken after the rows are held (ADR-0094 point 9).** `stepKeyTexts` leaves out everything but `create`, so the series of a numbered type comes while W-1's rows are held; a "Make" press that holds the series and waits for W-1 closes the circle. No wrong figure: one of two people reads an error, and the move is tried once more.
Cure: take the create's series in `stepKeyTexts` for a move into a new record.

## Your eight design rulings: kept
- **Money:** planned 225.25 + 101.25 = 326.50; posted cost stays with what was taken. An agreed record is asked anew: 950.00 passes, 1,051.25 above a limit of 1,000.00 is refused, both records counted together. Totals of both are derived again in the same commit.
- **Stock:** 4 and 2 held before, 6 after, one place; short is said. A line of which something was taken, received or delivered stays with its cost.
- **Stops:** running clock, drafted or issued bill of the record's line, charge, signature given or asked, approval, booking, waiting slip, an order's bill that names the job. Clocked hours go with their line; hours billed are those of the record itself, so none is billed twice.
- **Two people at one moment:** plan, locks, plan again with the same digest; lines before headers by ID; bill and make buttons ask the line's revision again under the lock.
- **Rights:** the record's own edit is the button's right, lines ask their own, create only for a new one; an own-records role is out. What a person may not see is told without a name. Another company answers as "not there".
- **Other doors:** assistant, file, step, automation and API cannot set the mark. Older releases keep their bytes; a company without it sees no change. Nothing in it names a trade.

## Tests owed, figures by hand (stock and money only)
1. A drafted bill line of 300.00 cannot move; bills stay 800.00. 2. Five made, two moved: refused; an ended one moves and is made once.
3. 0 held/3 free, then 3/0, back 0/3; 4 held into a new draft, then a line of 6 there: 4 held, not 10; the moved line can be edited there.
4. Plans 43.50, 29.00, 43.50, from both sides. 5. Clock on W-2, and 40.00 on W-2: it stays open.
6. 501 parts on one task: refused. 7. Customer changed: no way back. 8. Two at once on a numbered type.

## Join notes: merges without a conflict and is wrong
- **`staff_member_closed_part`, `staff_part_waits`:** 277 (0348, 0349, 0350, 0352), STAGE-BILLS-1 and LINES-FOLLOW-1 state them too. The last file wins and opens the others' parts, or `moveLines`. One last text with every row; this migration goes after 0353.
- **STAGE-BILLS-1, agreed total (money):** 150.00 covers lines of 214.00. Move a covered task of 80.00 to W-2 and it is billed there beside the 150.00; move the 150.00 line itself and W-1 bills 214.00 again. Until ruled otherwise: on a record with a live agreed total neither the total nor a line it covers moves. Its waiting lines and deposit sections: one test each. Its facts name a line's bill: keep `billed` for the new sources.
- **LINES-FOLLOW-1:** its memory of a hold stands on *released* holds, which do not move: W-1 goes on holding for a line it lost, W-2 does not follow. `settleHeldLines` is skipped for a move, so its help inside a record is not asked. Point 3(b) spreads there through `placedByMove`. "Who made a line" must stay the maker, not the mover.
- **277, prices and links:** the moved line's edit must not fetch a new price (same customer, agreed price stays): one test, 102.00 before and after, with a list that says 95.00 today. KIND-COUNT-1: a line that asks by kind counts as booked, so it stays; one test.
- **278, LINK-SET-LATER-S3:** a customer set later changes what two records agree in; point 7 covers the way back. Its count for the limit runs beside this one: 950.00 and 1,051.25 again on the joined tree.
- **CLOCKS-1:** run `move-clock-told` once on a line made by naming the work. **RENT-STOPS-1:** a booked line does not move; both change `step-locks.ts`, one order of keys after point 8.

## Slice 2
Wait for the next batch. Cutting a partly delivered line changes the key of made records and touches quantity, holds and price at once, and STAGE-BILLS-1 and LINES-FOLLOW-1 change the same ground. Slice 1 is whole without it; the wholesaler's partly delivered line stays owed, and the owner's note must say so.

## Filed
A cancelled booking still counts as booked; a hold keeps the old record's name in its number; "a new one" is offered though its first stage is not ticked, so no way back; "Make" that copies all lines may copy a moved one again on W-2 (say it on the page).
