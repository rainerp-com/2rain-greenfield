# BATCH 269, notes for its joining lane. Base: main b2e761bc9
Order: SMALL-FIXES-269, PREPAID-SPREAD-1, LINK-DAYS-1, WHOLE-SHOPS-1, then SALES-TAX-T1, T2, T3A if they are JOIN NOW in time.
## SMALL-FIXES-269: JOIN NOW at 0dfd6c1b2. No migration.
## PREPAID-SPREAD-1: JOIN NOW at d68c44e4c or later. Code accepted; the lane is on its last gates. A later head is welcome if `git diff d68c44e4c..<head> -- packages apps db` is empty; otherwise take d68c44e4c and say so.
Reader 219. ADR-0093 paragraph 4 gets one sentence: costs paid ahead are split in EQUAL months (333.33, 333.33, 333.34), income by days.
## LINK-DAYS-1: JOIN NOW at b74577062 or later, same rule with b74577062. Reader 219 clashes with PREPAID: the next free one.
`staff_part_waits` is restated by PREPAID and LINK-DAYS: ONE merged final text in the later migration, every clause of both and of main, checked clause by clause; the same for the worker's `onNoForm` list. Run both "closed for a signed-in owner" tests and their controls on the joined tree.
## WHOLE-SHOPS-1: JOIN NOW at 5dd12ef59, after the three above (its journeys then run on the joined tree). You also do, from its review:
1. Its record says plainly: hireClock also moves "today" in 16 ledger functions, the posting-date guard and the trial balance; stock dates over 33 days are not proven; two ids are copied by hand; the bill is "ready to bill" and a person presses.
2. Appliance test, about line 267: press "Bill lines" again and expect no second draft.
3. Rental journey: `waitToDecide(t, f, 2)` before `linkOwnContact`.
4. The stock control that proves little is reworded or replaced, as the review says.
5. The unused `customize` option of visitCompany goes.
6. A control for the 1,000.00 taken off the last invoice; the signed-price gap stands in the record's Answer.
## SALES-TAX-T1, T2, T3A: WAIT. They come in this order when this line says JOIN NOW.
