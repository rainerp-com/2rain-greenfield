Verdict: REVISE
cffeba834168c3cf9762cf1d82a4a54b8e01f29d
Code review, round 2 (Critical: bookings, stock, money). The packet's own changes since b2d7b6cfe, by reading only. Nothing was run: the amounts below are worked out by hand on the code.

The four examples of round 1 now come out right. One rule that is new in this round loses rent in silence, in two ways; both are in `creditedForCorrections` (`billing-corrected.ts`).

## The question
Can a corrected date still ...
- **change what an issued invoice said?** No. Nothing writes to it.
- **bill a day twice?** Not by Generate. By hand only after a warning that then goes away (small point 1).
- **skip a day in silence?** Yes, in the two cases below.

## Blocking
1. **The credit is given first and the hand-over taken back after it: the rent of the next hand-over is never billed and never said.** A credit from before a correction counts as "for another reason", also when the correction says it never went out.
   - By hand, 30.00 a day: 7 days, 210.00 issued. It was the wrong day, so 210.00 is credited; then "It never happened", twice. The SAME booking goes out again and is back after 5 days: 150.00 is owed.
   - `over` = billed 210 - credited before 210 - 0 = 0, so nothing is asked (`given` 0). Generate: 150 - 210 = -60, the credit of 210 covers it, settled: "Nothing new to charge." 150.00 is lost. Take back first and credit after, and it rightly says "bill CAD 150.00 by hand".
   - It is new: b130b0a4c said 150.00 here, because it counted every credit.
   - A use that never was owes nothing, so every credit on its charges, before or after, was for it. The rebooked path (B1) already does that. At a state `never`: start again with `given` = the smaller of all billed until then and all credited until the next state, in place of adding.
2. **What was billed by hand is left out of what a later correction made too much.** `billed` holds only the lines of the rule, never those with the mark.
   - By hand: 210.00 issued. Return corrected to 5 days, 60.00 credited. Back to 7 days, 60.00 billed by hand with the mark. To 5 days again: the page says "give a credit for CAD 60.00", and it is given on the first invoice. Back to 7 days.
   - Second time too much: 210 - 60 - 150 = 0, so that credit is "for another reason". `given` 60 - by hand 60 = 0: the review says "Nothing more is owed", Generate "Nothing new to charge". The customer stands at 210 + 60 - 120 = 150.00 for 210.00. 60.00 is lost, after a credit the page itself asked for.
   - Count the marked lines issued before that correction in `billed`. (Credited on the line made by hand it comes out right, so test it on the first invoice.)

One test to the cent and one control for each. The test "a credit for another reason ... before a correction" stays as it is: it is about a corrected time, not about `never`.

## The four of round 1, replayed on this code
- **B1.** 210.00 issued, taken back, credited, cancelled, booked again for 5 days: the old line is left out of the allocations, the days and the prices, Generate drafts **150.00**. With 60.00 of the 210.00 credited it drafts 150.00 and says 150.00 of the old one is still to be credited. Right.
- **B2.** Day 10: 210 - 0 - (210 - 30) = **30.00**. At the end 210 - (210 - 150) = **150.00**. After 100.00 by hand 50.00, after 150.00 nothing. On the day it goes out nothing. A credit for bad service is not asked back. Right, except for 1 and 2 above.
- **B3.** The return and the down time share revision r; a corrected hand-over writes r+1; the down time is found by the use row of r. Taken back and really back on day 12: 7 days, **210.00**. Down time ended by hand stays. Right.
- **B4.** The planned price now gets the issued start. "Void those charges, change its start to 3 May, then generate charges again": followed to the end in the test, **240.00**. One way out, and true.

## Small, may go with it
1. Billed by hand for a booking that was then taken back and booked again: the page says "150.00 is billed: credit it" only until the next hand-over. After that `uncredited` counts the rule's own lines alone and the reminder is gone. Add what stands by hand from before `since`.
2. The marked line is found by eight characters anywhere in the line. Good enough; say in the record that a line without the mark is not counted.

The small points of round 1 are done: the shorter time names the credit; the old draft is named with "archive that draft"; `booking_stock_paired` asks for the stock again; the second hand-over after a rollback is refused in words, whole; part-paid, old draft, available count and other company each have a test. Every control text of the changed evidence files stands exactly once at this head. No right is made or widened.

## What the joins must prove again
- **PAUSE-RENT-1** restates `booking_fulfil` and `booking_owner_live`: B3 (210.00) on the merged text; and with a down time that was itself corrected or entered late after the return. It then has a revision without a use row, `booking_ended_with_use` answers no, and it stops following the return. Also keep `corrected`, `undone`, `corrections` and `stock` in the merged read.
- **CREDIT-AHEAD-1**: its own credits do not count as billed, so Generate bills them again. The same credit must then not be asked by hand too. Example: billed ahead, credited by its button, return corrected to later: the difference comes once, from Generate, and `byHand`, the correction review and the dates review name no second amount. A credit made by hand beside it is still said. B2 (30.00, 150.00) and both blockers again on the merged text.
- Both: B1 (150.00) with an early bill or a bill ahead on the booking that was taken back; reader and migration numbers.
