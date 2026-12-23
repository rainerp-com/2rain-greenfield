Verdict: ACCEPT
c691d39edc47db97600e4d80d5745865e6ebced5

# FREIGHT-COST-1, independent review, round 4

Read: the packet's own commits since 62feba3b5 (c624da7ce, fb2d6f3ce, e4d484cfd, da86b0556, 55db4bbaf), its four merges by meaning, and trial merges with BATCH-260 bbdf07244, BATCH-261 56218fa85, READ-RIGHT-1, RETURN-CREDIT-1 and INVOICE-WORDS-1. By reading and by pure functions; no database, no test of the repository was run.

No blocking defect. Round 3's defect is cured at its cause.

## 1. The void of a wrong arrival: cured
- `stock_books_receive_whole` now adds the item's added cents to the one check of what stays, as the return to the supplier does. By script against its last live body (0164): only the declaration of `carries`, that check and its two messages differ. `stock_ship_relief`, `stock_book_merge` (from 0258) and `stock_books_send_back` (from 0248) differ only by the added cents.
- By hand: 10 at 8.00, 12.00 of freight, all sold for 92.00, a wrong arrival of 10 at 8.00: it is voided, stock 0 and cost of sales 92.00 as before. With the old check in the same model: refused. Four months of 10 in and 10 out with 2 always on the shelf: voided too.
- My own random books, written apart from the packet's code and from its test, now with moves between places and three currencies with 2, 0 and 3 decimals: 11,924 books of 40 steps (arrivals, freight, sales, goods given back, sent back and taken in again, voids, merges, undos, closed months, postings that wait). After every step and on every day the journal equals the sum of the items in each currency, no item is below zero, no cent is lost or counted twice, and an undo equals a book that never had the cost: 0 failures. In one of the three runs 7,830 wrong arrivals were voided at once, 84 of them after freight had left with every unit; none was refused for its value.
- The same books with the old check put back: 130 of 2,835 fail. So the books can see this defect.
- The product's own words about later costs equal my own figures in 148,094 comparisons with two decimals.
- A void that is still refused is refused rightly (25 in one run), and the words name used goods and an ordinary credit note. Two refusals by day remain, both in words: a void dated before the day of the cost, or before the day a waiting posting was released. A later day passes.

## 2. Who may read a cost line: right
- Every name goes through one gate, `stock_cost_reads`: the product and the arrival in the table, the record a charge was for, the bill named in "counts from". It asks the query that the type's create reads back; with no create, the only plain one; otherwise nothing is told.
- It is the same rule as READ-RIGHT-1's `recordReadQuery`, clause by clause. Asked of the built-in design, every type has exactly one answer.
- The assistant uses the same review. The packet adds no list, search, export or printed page of its own; history holds the id and the bill's own amount.
- The control puts the old question back and the test sees the name told by another right.

## 3. Freight on a job's own goods: once
By hand, equal to the test's table:

| Step | Stock | Cost on the job |
|---|---|---|
| 2 at 16.00 for the job, 12.00 of freight added | 44.00 | 0.00 |
| the job takes 2 | 0.00 | 44.00 |
| 6.00 more freight, billed and added afterwards | 0.00 | 50.00 |
| the job gives 1 back | 22.00 | 28.00 |
| that 1 back to the supplier | refused: 6.00 would stay on nothing | |
| instead out as used goods | 0.00 | |

- A bill line that names the job and the job's own order line is refused before the yes and again under the bill's lock. A line that names only the job costs it 12.00; adding that charge to stock takes the 12.00 off the job again, so it is never counted twice.
- COST-HIDDEN-1's rule is asked for every figure; TOTALS-SHOWN-1 reads no stock cost, so nothing is added twice there. There is no packet UNIT-COST in this tree; the average cost per unit is read through the wrapped functions and holds the freight.

## 4. The merges with 260: nothing lost
- Every line of BATCH-260 d2f8f94f5 that is gone was read: all are replaced on purpose. `earlyNotice`, `billStops` and `reviewed.table` stand together. In the snapshot nothing of 260 is gone and the new bodies are in it.
- The migration stands after 0260 and the reader 176 above 175, as asked for the tip it merged. Both numbers are taken by the pieces that join first: see the join notes.

## 5. READ-RIGHT-1: no other harmful pick by position
- `stock_cost_right` takes the first item query that states an average cost, exactly as COST-HIDDEN-1's `mayReadItemCosts` does. The product has one such query and Customize offers none, so both always agree.
- `stock_cost_names` takes the first numbering field by its id: it decides which number is shown, never who sees it.
- The act's own page, right and read-back are found by id.

## 6. GENERAL RULE and controls
- One compile check is new, `stockCostDeclarationProblem`. It speaks only when an operation carries the new block or its two new capabilities, so nothing that could be live before is refused. No older check became stricter.
- 50 controls of the packet. All 5,842 original texts of the repository that I could check stand exactly once (two name files I did not extract). The three new controls break what they claim. Of the older controls that moved with the restated function, each text is once in 0261.

## Join notes for 261
1. **Migration number, silent.** `0261_supplied_quantity_claims` (RETURN-CREDIT-1) has the same number, and git reports nothing; BOOKING-EDGES-1 holds a third, `0261_record_holds`. This one goes after all that joined before it. None of them states again a function that this packet states again or wraps, so the order among them is free. The number stands in: the file name; the evidence files FREIGHT-COST-1 (44), INV-BOOKS-RECEIVE (11), ORDER-SHIPMENT-BOOKS-1 (5), SUPPLIER-CREDIT-1 (1); `test/unit/declare-stock-costs-customize.test.ts:344`; the record.
2. **Reader 176, silent in git.** RETURN-CREDIT-1's `CREDIT_QUANTITY_OPERATION_READER` is 176 in the same family (the registry's unit test says so); 177 and 178 are taken; 179 is taken twice, by SERVICE-DUE-1 and by INVOICE-WORDS-1. The next free one is 180 or higher. It stands in `packages/canonical-model/src/stock-cost.ts:28`, the comment in `document-posting-engines.ts:307`, and the record.
3. **Shards, silent.** 275 holds `owner-clicks-carriage` (630 s) here, `merge-running-time` on 260, two of SERVICE-DUE-1, READ-RIGHT-1's `recorded-approver` (570 s measured, its tag says 240) and two of RETURN-CREDIT-1. Pack again.
4. **Counts:** tables 325 + 3 + 1 = 329. `CLASSIFIED` is counted anew (1773 and 1741 from 1729 give 1785). The snapshot merges without a conflict and must still be made anew.
5. **Conflicts, keep both sides:** `surface-composition.ts` (this packet's `reviewed.table` and RETURN-CREDIT-1's change of the same line), `plain-refusals.ts`, the imports of `open-item-capability-executor.ts`; with SERVICE-DUE-1 the lists in `shared.ts`, `change-kinds/index.ts`, `change-member.ts`, `patch.ts`, `targets.ts` and two unit tests. With 260's tip only `ci.yml`.
6. The rule of who may read a record stands twice, in SQL here and in TypeScript in READ-RIGHT-1. A test on the joined tree that asks both for every type would keep them equal.

## Not blocking
- The new half sentence "Or take Job 1 off this line and, once the bill is issued, add the cost to stock" is also said for a line that bills the goods themselves on an expense bill. Whoever follows it there puts 32.00 of goods into stock a second time. Begin it with "For freight or another extra cost:".
- That sentence is also said to a person who has no right to add a cost to stock.
- With other stock of the same item the job gets only its average part: 8 free ones at 10.00 beside its 2 at 16.00, 12.00 of freight, and the job's take costs 24.80, of which 2.40 is freight. True to the one method; worth a line in the record.
- Value without quantity for some days is listed in the record with its example, as ruled.
- The record: "gates green in lane" stands while the last gates run; "47 controls" is 50; the record claim still names 62feba3b5; "COST-HIDDEN-1 is not in this branch" is no longer so.

## Not verified
- No test, control or migration was run by me on PostgreSQL. The lane's last gates and full CI were not seen.
- My model knows a move between places only as a dated entry in the item's book; which place holds how many units is not in it.
- No page was looked at in a browser. How long the page takes with many charge lines was not measured: each reads the release again to ask who may read.
