# BATCH 268, notes for its joining lane (hiring, the rest). Base: BATCH-266 (264 + DELIVER-UNIT-1, EVERY-LINKED-1, PAUSE-RENT-1, CREDIT-AHEAD-1, FORM-GAPS-1)
Order: PRICE-KIND-1, REPEAT-BILL-1, JOB-RIGHT-1 (when BATCH-266 holds BATCH-265), HIRE-CORRECT-1, HIRE-RIGHT-1.
## 4. PRICE-KIND-1: JOIN NOW at 92ee1f3ca or later (ACCEPTED with its merge of BATCH-266); FIRST in this batch
## 5. HIRE-CORRECT-1: WAIT (one blocker; its own lane merges BATCH-266)
   Prove on the joined tree: with PAUSE-RENT-1, B3 (210.00) on the merged `booking_fulfil` and `booking_owner_live`, also for down time corrected or entered late after the return (it may stop following it), and the four new read keys kept. With CREDIT-AHEAD-1, the by-hand note and both reviews never ask for the same amount twice, hand-made credits are still said, B2 and both round-2 examples again. With both, B1 (150.00) where the booking taken back had an early bill or a bill ahead.
## 7. REPEAT-BILL-1: ACCEPTED, record BUILT at b113aa8c7: JOIN NOW, after PRICE-KIND-1; `unitThrough` must use `pricedInside(...).comes`, test 1,578.00
- FEE-28-1 (in 264): billing-generate.ts conflicts. In `chargeReasons` keep BOTH sides (quantity words and percentage words). Test a percentage with fewer and with more units.
- PAUSE-RENT-1: same function; join the quantity, early and pause words before this packet's `continue`, and keep `!paused.size` in the early way out. With CREDIT-AHEAD-1, in quote.ts and billing-generate.ts keep the `used`/`ended` block and `settled = unused !== undefined || ...`, or the daily run is refused on units that came back early; the run shows unused time as a reason, never bills it, and lists drafts for time ahead as "not issuable yet". Its daily run shows the "reading is needed" refusal and goes on until nothing is due. Test: 3 units invoiced, a pause entered later for those days, then 1 unit.
- PRICE-KIND-1, THE DANGEROUS ONE, git does not show it: this packet's `unitThrough` must rate a price agreed mid-hire as `pricedInside` does. Otherwise 840.00 is set against 789.00 invoiced, 51.00 a unit wrong once a unit is taken away. It must use `pricedInside(...).comes` up to that end, or else today's way with `offered`; `mayAddUnits` calls it too. Percentage `parts` are split by stretch and multiplied by that stretch's quantity. Tests: price agreed mid-hire with 2 units throughout = 1,578.00; the same with one unit taken away. The automatic issue passes the same supplied-line fence.
- Its migration 0272 is renumbered; also booked-record-draft.ts, component-registry.ts, staff-design-screen.ts by hand.
## HIRE-RIGHT-1: ACCEPTED at a6844519c; its own lane merges BATCH-266, that merge is read once: WAIT. With HIRE-CORRECT-1 join BY HAND, git does not show it
`booking_apply` and `booking_owner_live` with PAUSE-RENT-1 and HIRE-CORRECT-1; `booking_guard_fixed_unit` with HIRE-CORRECT-1; `booking_linked_state` with DELIVER-UNIT-1; `booking_fulfil` (restated by PAUSE-RENT-1 and HIRE-CORRECT-1) keeps its start from "no show". HIRE-CORRECT-1's "Change dates" changes the booking BEFORE the record, or the new date refusal stops it. Renumber 0272; reader 215 if free.


## HIRE-CORRECT-1 next to PRICE-KIND-1 (review of a960900e0)
The one sum's cost follows a price agreed half way: the difference is never called "too much" or "by hand". A hand-over made again freezes its price anew, a corrected time keeps the first. Keep both `whole` and `soFar`, and `agreed` in the fence. `comesTo` leaves out an earlier booking's lines and counts the button's credits. PRICE-KIND-1 restates none of HIRE-CORRECT-1's functions; its migration takes a number after it. One test to the cent: a price agreed from day 8, then the return corrected by two days.

## JOB-RIGHT-1: ACCEPTED with its merge of BATCH-265 (df17e4233, read; newest e11cba8c2): JOIN NOW once BATCH-266 holds BATCH-265; it brings the picture in the old sort order: regenerate it

## From the last review of PRICE-KIND-1 (7259cc66d), for the join
- New migration numbers for REPEAT-BILL-1's 0272 and HIRE-CORRECT-1's 0273. **Both still draft with `useFences: ... reviewed.use ? [...] : []`: put the agreed-price fence back there**, also for bills prepared or issued by themselves, or a draft at an old price can go out. One test each.
- REPEAT-BILL-1: `unitThrough` and `mayAddUnits` know only the opening's prices: use `pricedInside(...).comes` and `offered`; split percentage `parts` by quantity stretch. Two units come to 1,578.00.
- HIRE-CORRECT-1: `quote.ts`, `billing-generate.ts`, `billing-quote.ts` merge WITHOUT a conflict: read them by hand. `wholePrice` says 789.00 with 10 % off from day 8.
- A hand-over taken back and done again moves `frozen_at`; the issued invoice and its prices stay. Test.
- Listed limit: a rule priced by period, a hand-over more than a period late, a rise in between: "10 % off" is taken from the first period's price (81.00, not 90.00), shown before the yes.
