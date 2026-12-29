Verdict: ACCEPT
069322b818b7ca440ed90b6efee716fc67923aab

Join read against packet/BUILT-IN-OUT-1 at ac8444c487, with git only; nothing was run. The pieces were not read again. Read at 8bba13fd7d; the head since then differs in the record and one line of `ci-checkout.test.ts`, and the verdict holds for it.

**Musts: none.**

1. **Texts stated twice: whole.** 0405 is TAX-IN-COST-1's file byte for byte. 0406 and 0407 differ from their piece only by what the record says.
   - `stock_books_reconcile_movements`: TAX's rounding clause and MADE's two lines on own equipment, `jit` off.
   - `bill_issue_exact_review`, `open_item_post_claimed`: TAX's text with BILL's lone arrival and `movements`.
   - `staff_member_closed_part`: 0403's list whole, and BILL's four entries.
   - `ledger_cash_parts`: 0404's text; one new line, one line with two more reasons.
   - Searched 0398 to 0407: no function, constraint, trigger, table or index of the pieces is stated twice beyond the record's table. The schema picture holds the last texts.
2. **By meaning: right.**
   - Tax on a job's bill: both refusals are out, and no other code raises them. The tax stands on the bill line's own account under the job's mark, so it waits, goes into goods and comes back once: 120.00 + 50.00 + 2.50 = 172.50. For goods taken before their bill 4 of 10 of 8.40 = 3.36, and 5.04 stays in stock.
   - Cash basis: a finish was left out before too wherever it was only cost against stock, so the new line changes no older case. A wage that waits counts once, when paid. When goods count when sold, parts that wait cancel their own cost and hours are "moved". Equipment leaves and enters by its stock line alone.
   - The follow-list: a copied day is a copy now. A finish, and its undoing, is no step of a list.
   - COUNT-ORDER-1's question inside a list joins the list's own connection, so a signed-in person does not wait for themselves.
3. **Rights: exactly seven new grants**, six to `north_star_runtime`, one to `north_star_module_runtime`; none to PUBLIC, none on a table. No other function changed its grantees or its DEFINER. 0405 and 0407 grant nothing. The new parts and kinds stay closed in the signed-in builder. Nothing is there that the owner has not approved. One phrase is not exact, see A.
4. **Built-in orders:** the new engines and the three migrations name none. Of the new tests only `figure-lists-orders` stands on the frozen design. 459 + that one + four that BUILT-IN-OUT-1 kept in a second list = 464; two others left it.
5. **By hand, worked again:** 120.00 + 4.20 = 124.20, 12.42 each. 8 x 12.42 + 80.00 = 179.36, half is 89.68. 204.20 - 89.68 - 12.42 = 102.10. When paid: 200.00 - 80.00 - (124.20 - 12.42) = 8.22. When sold: 200.00 - 89.68 = 110.32. Owed 134.40 - 13.44 = 120.96. All agree with the test.

**After, no reason to wait**
- A. The record says of the seven functions "each asks the person's rights again". Six do. `own_equipment_stands` asks none: it answers the program yes or no.
- B. Two pieces pass each other. COUNT-ORDER-1 warns when a document is dated before a posted count. BILL-FIRST-1's list moves its arrival to just after the item's last movement, and a count that found the goods is such a movement. So: 10 come on Monday, a count on Wednesday finds and books them, the paper is booked on Thursday: 20 stand for 10. The review does say that the goods come in on the later day, and why, but not that they were counted. Stock was the same without the join, and an arrival is never refused for this, so it is no must. Cure: ask `countedLaterWords` with the day of the paper as well, and one test. Found by reading, not run.
