Verdict: REVISE
62feba3b5900af8e9b386c4bfb4f2654e2012978

Round 3. Read: a785dec53, 6f74ea216, 3e9250688, b06e41783 and the three restated functions; the merges of MERGE-RECORDS-1 and BATCH-258 only where this migration restates them.
Both defects of round 2 are closed at the cause. No silent defect: no wrong cent, no lost or repeated posting, no wider right. One defect blocks. It is the point the record lists as "found, not changed"; it is far more ordinary than the record says. The fix is one line of arithmetic in one function.

## Blocking

**1. Once freight has left with sold goods, wrong arrivals of that item can no longer be voided, and the refusal is untrue.**
`stock_books_receive_whole` (body of 0164, renamed in 0248), its last look: `sum(k.minor_delta)<0 OR (sum(m.quantity_delta)=0 AND sum(k.minor_delta)<>0)`. It adds the goods' own cents only. A sale takes the freight out inside its own cents, but the freight that came in stands in `stock_cost_shares`, which this sum does not read. So the sum is short by ALL freight ever added to the item, and that shortage never goes away; it grows with every freight bill.
- Smallest case: 10 arrive at 8.00, freight 12.00, all 10 are sold (92.00). A wrong arrival of 10 at 8.00 is entered and voided. True value after the void: 0 units, 0.00. The check sees 80.00 - 92.00 = -12.00 and refuses. Without the freight the same void goes through.
- No sell-out is needed. 10 in and 10 out a month, 12.00 freight a month. With 2 always on the shelf no arrival can be voided from month 2 on, with 5 from month 4, with 10 (92.00 of stock) from month 7, and never again after that. The wrong arrival itself carries no freight.
- What the person reads: "Enter the actual unit cost and one known currency for every line before receiving into the books." Every line has a cost, and nobody is receiving.
- Way out: there is one, but nothing names it: send the same goods back with "Return to supplier" (`goods_receipt_return`, another right). `stock_books_send_back` does count the added cents, so it passes and settles the same clearing amount. Undoing the freight is refused (`stockLeftSince`).
- In my random books about 1 void in 12 that the books could bear was refused this way (292 of 3,446).
- Why it blocks: this packet makes it. Before it the two sums were always equal. It hits the ordinary use of the feature (freight on every delivery), not a corner, and it takes away the normal correction of a typing mistake. Round 2's second defect was of the same kind and rarer.
- Fix: in that one check add the item's `stocked_minor`, as `stock_books_send_back` and `stock_book_merge` do now (restate the function whole from its last live body, nothing else). It is the ONLY function left that judges what stays by the goods' own cents: I went through the last body of every function that sums these cents. In my model with that one change, 7,135 more random books hold and no void is refused that the books could bear. `stock_cost_outcome_guard` still refuses a void that would leave freight on nothing.
- When the void is refused rightly (the rest would be below nothing), give it the words of `stockAccounting.returnValue`, not those about a unit cost.
- Tests: the smallest case, allowed, books by hand; and in `stock-cost-random` take out the `voidArrivalOwnCents` branch, so that a refusal the whole value does not deserve is red. One control: the added cents left out of that sum.

## My own model
Own code, apart from the packet's and from its test model: a port of the SQL (guards, relief, trace, day plan of the undo, sending back, taking in again, voids, merges with goods carried on, releases) beside an exact replay in fractions. 12,206 random books, 14,361 undos: receipts, takes, part returns, goods back billed and not billed, several freights over several items, costs dated ahead, closed months, postings that wait and are released later, days in any allowed order. After every step, for every item and EVERY day:
- No item below zero on any day. The journal equals the sum of the items on each day. Every movement's cents, every stocked part and the item it stands on are equal.
- An undo gives exactly the book that never had the cost, for stock, cost of sales and expense.
- Each refusal of an undo or of goods going back was deserved; none that should be refused went through. The product's own `replayInventoryValue` states each item, to the cent, and `laterCostHeld` gives my figure in all 69,609 comparisons.
- The model does see faults: with the old look at "now" 45 of 769 books break, without the wait 13 of 2,168, without the check on goods sent back 475 of 861. The release day it hardly meets (0 of 1,855); there the packet's own test and control stand.
- Value on days with no goods: it can still happen, always above zero and only for a time. Listed in round 2: the cost is dated before goods that came back later. New: one freight over two items is undone on the later day of the two; if the other item's goods left meanwhile, its cents stand alone until that day (0.37 for one day in my case). Follows from one journal on one day; not blocking.

## The questions
1. **Undo on past days:** closed. All three conditions stand in `stock_cost_undo_plan`, each per item, each with a control. The case of round 2 is refused.
   **Goods with a cost go back:** closed. 92.00 less 18.40 less 24.00 = 49.60 on 5. Void is told from sending back by the action, which `stock_books_send_back` already requires to be another one. The ways out are followed to their end on documents built in Customize.
2. **A void refused with untrue words:** blocks, above.
3. **Goods back to the supplier:** both return pages say, before the yes, how much freight stays on how many (only to who may read costs). The credit due is the goods' own 24.00, without freight, and the credit note uses exactly that.
4. **SQL by script:** `stock_ship_relief` against 0256, `stock_book_merge` against 0256, `stock_books_send_back` against 0248: only the added-cents lines differ; every other clause stands. The wrapped reads add nothing when there is no cost. The new internal functions are revoked by the loop at the end; no new grant, no new table right, both acts still by name only.
5. **Round 2's right things** still hold: the trace, the split, one rule for costs, the locks. **Controls:** 47, all `original` texts once; so are all 5,656 of the repository. The 8 new and 3 re-pointed ones remove what they name.

## Not blocking
- `returnLeavesCost` is also said when the freight left with goods long ago and nothing of it is here (139 refusals in 4,951 books): the reason is then the average, not a cost that "stands on goods". The way out in the sentence is right.
- After dear goods went back the page can say "2, worth CAD 10.00 ... and CAD 50.00 of cost added later stays on the 2 still in stock": more than the whole worth. Say at most the worth, or add "the rest is worth less without it".
- The record's `record-claim` names head 172c3c580 and lacks `stock-cost-ways-out.test.ts` and `supplier-return-review.ts` of round 2.

## Join notes for BATCH-260 (read at ac019821d)
1. **Migration.** A trial merge gives NO conflict and leaves `0257_merged_records` and `0257_stock_cost_additions` side by side, the second BEFORE `0258_merged_stock`. That order is wrong: 0258 creates `stock_book_merge` and replaces `stock_ship_relief` without the added cents (it should stop loudly, because `stock_book_merge` then exists already; do not cure that by hand in 0258). Put it after `0258` and after every other: RETURN-CREDIT-1 holds 0260, PART-FOR-JOB-1 brings one more, so 0261 or 0262. The number stands in 42 lines of this packet's control file, 4 of ORDER-SHIPMENT-BOOKS-1, 1 of SUPPLIER-CREDIT-1, `declare-stock-costs-customize.test.ts`, the kernel note and the record; the comments that name 0256 become 0258.
2. **Reader 170 merges silently and is too low:** 260 reads 173, RETURN-CREDIT-1 176, SERVICE-DUE-1 179. A server that knows 173 but not this packet would take such a design for one it can read. Give it the highest free number at the join.
3. **Restated functions:** `0258_merged_stock` in 260 is byte for byte this branch's 0256. 0255 to 0259 of 260, RETURN-CREDIT-1's 0260, PART-FOR-JOB-1's and INVOICE-WORDS-1's migrations, BOOKED-NUMBER-1 and UNIT-EXCHANGE-1 restate none of the seven functions and views this one restates or wraps. After the fix above there is one more: `stock_books_receive_whole`; nobody else touches it.
4. **`capability-inserts.ts`** merges cleanly and rightly; the two rows keep their third value `'none'`.
5. **`surface-composition.ts`**, one conflict in the prepared Task: keep 260's `earlyNotice` and `billStops` AND this packet's `reviewed.table` section. Taking 260's line alone drops the split table before the yes. The `itemCostFieldIds` rule for cells merges by itself.
6. **PART-FOR-JOB-1:** a freight line that names the job and the job's own order line is refused at Issue; one that names only the job is not. Either way the cost lands once: "Add cost to stock" takes it off the job and the take brings it back. Its words should offer that: take the job off, then add the cost to stock. Its lowered holds when goods go back do not touch these functions.
7. The other conflicts (`ci.yml`, `package.json`, `run-matrix.sh`, the live target test, the manifest, ORDER-SHIPMENT-BOOKS-1's controls, `reachability-producers.ts`) are lists. `db/schema.snapshot.json` merges without a conflict but must be made anew.
8. The rule for who reads costs stands in SQL and in `item-costs.ts`: keep the test that compares them.

## Not verified
No PostgreSQL run: the red runs, races, timings and the clicked journey are the lane's word. That "Return to supplier" passes in the blocking case is by reading and in my model, not run. The lane's last gates. Two currencies or two units on one item are not in my model.
