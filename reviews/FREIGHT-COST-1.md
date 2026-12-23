Verdict: REVISE
7c70bf18c045fda009ede558e832dc7bfbde2297

Round 2. Read: the packet's own commits since b32daef54, and the join of `stock_ship_relief`, `stock_book_merge`, `stock_books_send_back` and the claims view. The branch moved while I read (now f1fb74a5b, migration 0257): the SQL is the same but for four comments, and the costing files are byte for byte the same, so everything below holds there too.
Five of the six points of the ruling are closed at the cause. Point 2 is closed for goods that leave, not for the undo (defect 1). Defect 2 is a dead end the brief asked about.

## Blocking

**1. An undo can put the stock account below zero on past days (point 2 of the ruling).**
`0256_stock_cost_additions.sql`, `stock_cost_undo_plan`. "The rest may not be worth less than nothing" (`undoLeavesLess`) looks at the item as it is NOW; the entry is dated on an EARLIER day (the day of the cost, or of the last movement back). What arrived between those two days hides the hole. By hand, and run with the product's own `freezeReceiptCosts`, `freezeStockCosts` and `addedCostEntries`; this is the packet's own test "an undo never leaves the rest worth less than nothing" plus one arrival:
- 1 June: A 10 at 1.00, B 10 at 15.00, take 10 (80.00), freight 100.00 on A, of which 50.00 stays: 130.00. 2 June: 8 of B go back (120.00): 2 units, 10.00. An undo now is refused, rightly.
- 4 June: 10 more arrive at 8.00: 90.00. The undo is now allowed (90.00 is more than 50.00) and is dated 2 June.
- The stock account stands at **-40.00 at the end of 2 and 3 June**. On 4 June it is right again, so neither the books check nor the trial balance says anything. If the month ends between them, that month closes with stock below zero.
- A second cost with a later day hides the hole in the same way.
- Same function, second way (by reading only): it never asks whether what came back is in the books. The act of adding refuses while a posting waits (`notBooked`); the undo has no such check and takes the day of the MOVEMENT, not of its release. Take 10 of 10 that carry 12.00, retire the cost of sales account, all 10 come back: the return is held (`missingMap`), its 92.00 is not in the account. The undo is allowed and takes 12.00 out of an account that stands at 0.00.
- Fix: refuse the undo while a posting of these items waits, as adding does; take the release day where there is one; and allow it only when, on its own day and every day after, what the books hold of the item is not less than the cents that leave. Else the refusal that exists.
- Test: the case above, refused; and the held return. Why the random test misses it: its model dates the undo with the same rule as the product, and the "below zero" check adds three items together. Check each item on each day.
- How often: rare. Goods must go back to the supplier at a cost far above the average. About 6,500 random books of mine did not meet it; the made case meets it every time.

**2. Once any unit has left, goods that carry a freight cost can never go back to the supplier, and the way out it names is refused.** Not silent, but ordinary, and your question 4.
`stock_cost_movement_guard` (`receiptHasCost`); sentence in `stock-cost.ts`.
- Scenario: 10 arrive at 8.00, freight 12.00 is added, 2 are sold, 3 of the other 8 are broken and go back. Refused: "A later cost was added to these goods. Undo it on its bill first, then take the arrival back." The undo is refused: "Stock of these items left after this cost was added ... Take those goods back first, or leave the cost as it is." The person goes round in a circle.
- The packet's test "the added cents count for what may go back" ends in exactly this state (15 of 20 taken, 1 of A refused) and calls it "waits for its undo".
- Least fix: this sentence gives the way that works, as `returnLeavesCost` does (take them out as used goods at the value stock holds for them, and enter the supplier credit as an ordinary credit note), and a test follows it to its end.
- Better, and small: allow it when goods of the item stay. The goods leave at their own cents, the freight stays on the rest, and the check that exists already refuses when nothing would be left. Voiding the whole arrival stays refused.

## The ruling, point by point
1. **A charge is its journal line:** closed. Options, arguments, plan, "used", undo and the unique source all name the line; the digest holds entry and line. Two jobs on one account no longer meet.
2. **No cost before its day:** closed for takes, sales, returns, voids and merges, in one trigger under the item's lock. Open for the undo (defect 1).
3. **Goods sent back:** closed in both orders. In the trace the rest goes to the goods still out; in the books `stock_books_send_back` and the guard on the decision both count the added cents.
4. **Merged items:** closed. The cost follows the goods along a chain and through goods carried on after a return.
5. **One rule for costs:** `stock_cost_right` finds the same query and the same reads as `item-costs.ts` at 9caf7c93f, in one same company or everywhere.
6. **Joined:** see the next two parts.

## My own model
Exact fractions, own code, over the product's pure functions and a port of the SQL (trace, guards, undo). About 6,500 books: receipts, takes, part returns, goods sent back billed and not billed, merges, goods carried on, one or two costs on several lines, undo, costs dated ahead, days in any allowed order. No difference of a cent in the trace, in where the cost stands or in the relief of a take; stock plus cost of sales equals what was paid; no value on no goods; no take blocked by a cost dated ahead whose undo was blocked too. Not in it: two currencies on one item, two units of measure, voiding an arrival, held postings.

## The restated functions
- `stock_ship_relief` against 0255: only the added-cents rows, the named order keys and the count that leaves those rows out. Every "funded" clause is there.
- `stock_book_merge` against 0255: only the added cents in the last sum.
- `stock_books_send_back` against 0248 (its only earlier body): only the last look at what stays, with a second sentence.
- The claims view: all three arms of 0251 with both exclusions, plus one.
- 258's `0254_unit_exchange` and BILL-TAKEN-1's migration restate none of them, nor what this packet wraps.

## Two people at once
By reading: items in ascending order, then the company's books row; a merge takes both items in id order. A merge that commits between the look at the chain and the locks changes the plan, so the digest refuses. I found no opposite order.

## Not blocking
- `freezeStockCosts` says "A cost added later stands on goods of this item" also when that cost was already undone (it asks whether a row exists, not whether the sum is zero). The database says the right sentence; the page meets the wrong one first.
- After a merge, an undo says stock "left". It did not leave, and "take those goods back first" cannot be done. Say the part was merged.
- `sourceInUse` ("Undo that first, then void the bill") has the same circle once goods left; name the credit note.
- The undo page asks only `stock_cost_right`, which also holds when all reads are held in ANOTHER company. Ask `stock_cost_readable` for this company before it tells the stocked part. The digest it gives such a person is made from the withheld figure too: leave that out of the hash or hash it with the entry only.
- Between the day of a cost and a customer's return the account can hold freight while no goods are here (added after the return, dated before the sale). That follows from one journal on one day.
- The record says "all 27" controls ran red; the file has 39. Say which ran. Its base line still names aa70a1738 and "0257 was foreseen".

## Controls
All 39 `original` texts occur once and remove what they name; so do all 5,629 texts of every evidence file at this commit. Missing: the two cases of defect 1.

## Join notes for BATCH-259 or 260
1. **Always after MERGE-RECORDS-1.** 259 (d7a7632a7) ends at 0255. MERGE-RECORDS-1 becomes 0256 and 0257, BOOKED-NUMBER-1 0258, RETURN-CREDIT-1 0259, so this one is **0260** in that order; else the next free one. The number stands in 35 lines of this packet's control file, 4 of ORDER-SHIPMENT-BOOKS-1, 1 of SUPPLIER-CREDIT-1, `declare-stock-costs-customize.test.ts` and the record. The migration's comments name 0255/0256 as the source of the merge bodies.
2. Compare the three bodies again with the LIVE ones after MERGE-RECORDS-1's last commit. At f1fb74a5b they are equal to what I read.
3. I looked at the migrations of RETURN-CREDIT-1, BOOKED-NUMBER-1, GREEN-TAG-1, BOOKING-EDGES-1, PART-FOR-JOB-1, FACTS-1, HAPPENED-1, INVOICE-WORDS-1 and SERVICE-DUE-1: none restates a function of this packet.
4. **Counts:** tables 3 more (259 has 325, so 328). `CLASSIFIED` 35 more for this packet and 8 more for MERGE-RECORDS-1 (259 has 1710, so 1753 with both), plus the new controls. Reader 170; readers merge without a conflict, look by hand.
5. **By hand with 259:** `surface-composition.ts` (keep COST-HIDDEN-1's `itemCostFieldIds` cell rule), `inventory-posting-service.ts`, `posting-kernel-guarantees.md`. The other seven conflicts are lists to regenerate; both schema snapshots once at the end.
6. `capability-inserts.ts`: the two new `none` rows stay together with TOTALS-KEPT-1's narrowed rows.
7. With COST-HIDDEN-1 the rule stands twice, in SQL and in `item-costs.ts`: who changes one changes both. Keep the test that compares them.
8. Shards at f1fb74a5b: 230, 234, 234, 236, and the clicked journey alone in 265 (estimate 630 s); all provisional.

## Not verified
No PostgreSQL run: the races, timings, the red runs and the clicked journey are the lane's word. The held-return part of defect 1 is by reading. The new shard layout was not checked. MERGE-RECORDS-1 and BATCH-258 have their own reviews; I read them only where this packet touches them.
