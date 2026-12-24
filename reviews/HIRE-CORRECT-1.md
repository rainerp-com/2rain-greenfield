Verdict: REVISE
a960900e0eff635cac7a41d42a1b2b3099ca2652
Code review, round 4 (Critical: bookings, stock, money): round 3 and the merges with PAUSE-RENT-1 and CREDIT-AHEAD-1. By reading only. Nothing was run; amounts are worked out by hand on the code.

Everything asked in round 3 is done and right. The merge opens one new way to lose rent in silence, where the two packets meet.

## Blocking
**A rule that gives time back: taken back, credited as the page asks, and out again on the same booking. Nothing is billed and nothing is said.**
- By hand (day 100.00, week 400.00, 28 days 1,000.00, 12 %): 28 days billed ahead, 1,120.00 issued. The hand-over was wrong: the return and then the hand-over "never happened". Generate and the record say "It was never handed over. CAD 1120.00 is billed: give a credit for CAD 1120.00 on ...". The button of CREDIT-AHEAD-1 cannot do it, because the same refusal stops its review, so a person makes the credit by hand. The SAME booking goes out again and is back after 10 days: 700.00 + 84.00 = **784.00** is owed.
- `reviewChargeBinding`: only the button's own credits lower a line (`ahead.own`), so 1,120.00 still counts as billed. 784 - 1,120 = -336 is "unused time"; the hand-made credit of 1,120.00 covers it, so no credit is drafted either. `corrected` is false for every such rule (`hasBillingUnusedTimeCredit`), so the one sum is not asked. "Nothing new to charge": 784.00 is lost. After 28 days it is 1,120.00.
- "The charges bill a credit again by themselves" is true for the button's credits only, not for the one this page asked for.
- Booked again as ANOTHER booking it is right: its lines are left out by `since`.
- Fix: what was credited, by whom ever, on lines billed before a hand-over that was taken back counts as not billed, as `own` does; or ask the one sum there. One test on PostgreSQL to the cent, one control. "Credited for day 10, corrected to day 12" must stay 100.00 + 12.00.

## Same round, small
1. **The review before the yes does not know the planned stop that comes back.** 30.00 a day, a stop on day 10, returned on day 5 (the stop is taken off), the return corrected to day 14. `plannedPrice` reads only what is not void (`booking.ts`, engagements), so the page says 420.00, and with 150.00 issued "the next charge bills the other CAD 270.00". Generate then rightly bills 150.00, 300.00 in all. No wrong bill, but the price shown is not the price billed, which is this packet's own harm. The same for a return taken back. Price it with the stop, and say in words that the stop counts again. The test with 300.00, 240.00, 300.00 only has to read `shown` too.
2. `issuedWords` in the dates review returns `GIVES_BACK` alone and drops the sums of a second rule on the same record. The correction review shows both. Show both here too.
3. For "It never happened" the correction review says, under such a rule, that the credit is drafted by the record. It is not; a person makes it.

## (1) Round 3 against the ruling
- **Every place shows the sum's own answer:** the dates review, Generate, the record and the earlier-booking reminder; the filter is gone. 336.00 issued for 3 days, 112.00 credited for 2, back to 3: all three pages say "CAD 224.00 stands billed ... bill CAD 112.00 by hand", then a day more: 112.00 by Generate and 112.00 by hand. Right. Not so only for rules that give time back (above). Where the use was never corrected a goodwill credit is not asked back, by the review and Generate alike.
- **A credit without a line** is named with number and amount after a take-back, in the reminder and beside what is too much; only the rest is asked. A payment is not taken for one. Right.
- **The many-orders test** plays 600 orders of 6 steps with the same fixed seed, now with a credit without a line and a second booking, found by the real `ofEarlierBooking` and the real mark. The dates button is played as "longer" and "shorter", which is the same sum. The compared sum is still written apart, and each kind of step must be met more than 40 times. When nothing is due next, the test compares the page's next amount with itself; the amount by hand would still catch it.

## (2) The merges
- 5fe694ad5, bb3ed17b7 and 6712e7d0d have no hand-made part. 484809746 and d7d96cb23 were read whole.
- **B3 with a pause:** 210.00, also when the down time was entered after the return until that moment. Down time put right after the return now follows too: the use may be older than the pause. What I asked for at round 2 is closed.
- **A planned stop** comes back when the return that took it off is taken back, and follows a corrected return: 300.00, 240.00, 300.00. A stop that a person took off stays off.
- **Credited for day 10, corrected to day 12:** 100.00 + 12.00 once, "Nothing new to charge" after it, no amount by hand anywhere.
- **Functions restated:** every one was compared with its newest earlier text, on this branch and on packet/BATCH-266. `booking_fulfil`, `booking_apply` and `booking_owner_live` stand on the text of 0278 there, word for word, plus this packet's lines. The other eight have the same newest text on both branches. Both sides are kept.
- Every control text of the changed evidence files stands exactly once (30, 20 and 19 for the three packets).

## Two orders of my own
1. Billed ahead, taken back, credited, out again on the same booking: 784.00 lost. Wrong, the blocker.
2. Stop on day 10, back on day 5, corrected to day 14, that return taken back, really back on day 16: the stop is open again and ends the rent at 10 days, 300.00. Bill right; the review before the yes shows too much (small 1).

## For the join on packet/BATCH-266, next to PRICE-KIND-1
- **Numbers:** 0273 here becomes 0279 or later, after 0278; the controls of PAUSE-RENT-1 that point at 0273 follow. PRICE-KIND-1 restates none of these booking functions; its 0272 takes a number after.
- **DELIVER-UNIT-1** changes `booking-capability-executor.ts` and `inventory-posting-service.ts`, and both conflict. A hand-over by a delivery step must take the same way here: after a take-back it uses the corrected stock legs or is refused with `booking.handedOverBefore`, never the first leg again.
- **PRICE-KIND-1 and the one sum:** the cost must be what Generate charges when a price was agreed on the record half way (`pricedInside`), with the prices of that record and the moment they were frozen. Test: a hire billed at one price, another price agreed from a later day, the return corrected. The difference in price is never said as "too much" or "by hand".
- **Frozen price:** a hand-over taken back and made again is a new use, so the price is frozen anew at the second one; a corrected time keeps the first. Test both.
- In `arrears.ts` both `whole` and `soFar` stay, and in `fenceOf` both `agreed` and the use cursor. "What the hire comes to" (`comesTo`) must not count lines of an earlier booking as billed, and must count the button's credits.
