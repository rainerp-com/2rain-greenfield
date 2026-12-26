Verdict: ACCEPT
dcb4249268a83f0c1645d59e2e3d5c1e4207ccef

Slice 1, second read: only the difference since f7f6851e5. Read only, nothing was run; the lane's record says its gates on this tree are still going, so this acceptance stands on their green. All eight points are cured as asked. One small correction goes into the commit that brings the gates; it needs no further read.

## The eight points
1. **Billed twice: cured.** A live claim on the bill's own line is `billed`; of 800.00 the 300.00 line stays and I-1 is issued for 800.00. Bills typed by hand can now move lines between drafts; an issued bill stays shut, for the line's edit asks the stage of both bills. Control.
2. **Made twice: cured.** `made` for a line of a live made record, asked with the store's own "is it over". 5 bought, 326.50; two called off, moved, bought once: 326.50 on two orders. What is made after a move stops the way back. Control.
3. **Held: cured.** Quote: 0 held/3 free, 3/0, 0/3, and the page says so before the yes; what is let go is passed on to the next in line. New draft: 4 held, not 10, the line can be edited (3), opened it holds 9; back on W-1 the hold is the action's again. Two controls.
4. **Kept plan: cured,** from both pages: 43.50, 29.00, 43.50; the archived one gets none. The way back from the new record's page failed as a whole before; that is cured too.
5. **Archiving: cured.** A clock, a cost of 40.00, a bill, a booking or a made record keeps W-2 open, and the page says why it stays.
6. **Over 500: cured** for every table that goes along, in the offer, the plan and the way back; part 550 is the test.
7. **The way back asks again: cured** for customer, currency, place and what the lines read. Control. See the correction.
8. **Locks: cured.** The new record's series comes before the rows; the test holds the series and finds both rows free.

**Agreed price: refused in words, both ways.** 150.00 for 134.00 and 80.00: the covered line does not go, the line with the price does not go, none comes in ("the agreed price ... stands for all of it"); who may not read that line hears no name. Taken off, the line goes. Control. That none comes in is right: it would never be billed.

## One correction, no further read
**A record without a customer can be split but not taken back.** Point 7's check refuses when a customer link is empty, also when it is empty on both because the new record was made that way. It holds for every link to a customer or supplier, so an empty "Bill to" beside a filled customer is enough.
Example: the workshop's own job W-1, no customer, 225.25 and 101.25. Two tasks are split off by mistake into W-2. "Take back" says "One of the two records has moved on since", which is not so, and by hand W-1 is not offered either (empty is like no other). No figure is wrong, but the split stands.
Cure: in `backProblem`, empty on both is alike when the move made the record (`kept.made`). Test: that split and back, 326.50 again; the control of point 7 stays as it is.

## Does a cure break anything else? No
A company without the button sees no change; the new index is only for finding. No new role, right, ledger role, account or tax rule. The reads of what stands go in parts of 1,000. My eight design rulings hold as before.

## Join notes: merges without a conflict and is wrong
- **`staff_member_closed_part`, `staff_part_waits`:** 277 (0348, 0349, 0350, 0352), STAGE-BILLS-1 and LINES-FOLLOW-1 state them too. The last file wins and opens the others' parts, or `moveLines`. One last text with every row; this migration goes after 0353.
- **STAGE-BILLS-1, agreed total (money):** 150.00 covers lines of 214.00. Move a covered task of 80.00 to W-2 and it is billed there beside the 150.00; move the 150.00 line itself and W-1 bills 214.00 again. Ruled: neither the total nor a line it covers moves while it stands, and none comes in. This packet asks `agreedPriceOf` (`still` in `lines-moved.ts`), which knows prices billed in shares only: at the join `still` must ask STAGE-BILLS-1's total too, with 150.00 / 214.00 / 80.00 as the test. Its waiting lines and deposit sections: one test each. Its facts name a line's bill: keep `billed` for the new sources.
- **LINES-FOLLOW-1:** its memory of a hold stands on *released* holds, which do not move: W-1 goes on holding for a line it lost, W-2 does not follow. `settleHeldLines` is skipped for a move, so its help inside a record is not asked. Point 3(b) spreads there through `placedByMove`. "Who made a line" must stay the maker, not the mover.
- **277, prices and links:** the moved line's edit must not fetch a new price (same customer, agreed price stays): one test, 102.00 before and after, with a list that says 95.00 today. KIND-COUNT-1: a line that asks by kind counts as booked, so it stays; one test.
- **278, LINK-SET-LATER-S3:** a customer set later changes what two records agree in; point 7 covers the way back. Its count for the limit runs beside this one: 950.00 and 1,051.25 again on the joined tree.
- **CLOCKS-1:** run `move-clock-told` once on a line made by naming the work. **RENT-STOPS-1:** a booked line does not move; both change `step-locks.ts`, one order of keys after point 8.

## Slice 2
Ruled: the next batch. The record says plainly that a partly delivered line stays where it is; the owner's note must say it too.

## Filed
The yes to a way back does not carry whether the new record is archived: a clock started or ended in between changes that without "read again" (nothing is lost). A single hold of an action whose stage does not hold comes back as a saved line's hold, same quantity. The lane's own five filed points stand; no round.
