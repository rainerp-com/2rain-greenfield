Verdict: REVISE
b32daef544802c474eb33c4dd361f9f63b21f823

First round. Base packet/BATCH-257 at 287962af9; only the packet's own commits. Read line by line: 0248, the TypeScript of the plan, the review page, the replay, the change kind and the controls. Two defects block. The costing arithmetic itself is right.

## Blocking

**1. A bill that charged one account for two jobs takes the cost off the wrong job, and part of it can never be added.**
`db/migrations/0248_stock_cost_additions.sql`, `stock_cost_sources` and `stock_cost_plan` (`SELECT * INTO src ... WHERE args->>'account' IS NULL OR s.code=args->>'account'`).
The comment says "One journal line per account, as the bill posted it". That is not so. Since 0188 (`open_item_post_counter_plan`) a bill whose posting rule has `costObjectLink` posts one journal line per account AND record. Customize offers that link to every owner-built bill type with such lines (`targets.ts`, `costObjectLinks`), and `stockCostBillTypes` accepts the type.
- Scenario: a carrier's bill of 100.00, line 1 60.00 for job A, line 2 40.00 for job B, both on 5200 Freight. The journal has two debits on 5200. The page offers "5200 Freight, 60.00 left of 60.00" and "5200 Freight, 40.00 left of 40.00"; both options carry the same value, `5200`.
- The person picks the 40.00 of job B. The database takes whichever row comes first (no ORDER BY), normally job A's. It credits 40.00 on job A: job A shows 40.00 too little cost, job B keeps 40.00 that is now also in stock. The review names only the account, so nobody sees it.
- Adding the whole 100.00 is refused ("Only 60.00 of this charge is left"). Once 60.00 is used, the 40.00 cannot be reached at all.
- Fix: name the source by its journal line, not its account code (entry line number as the option's value and in the arguments); show the record in the option and in the review; order the sources. Or credit every line of that account by its own amount. Correct the comment and claim 2.
- Test: a posted bill with 60.00 and 40.00 on one account for two records; add 40.00 from the second, check each record's cost; then add the 60.00. A control that drops the line number must go red.

**2. A take can be booked on a day before the added cost is in the books, and carries its cents.**
`stock_cost_place` puts the added cents at the end of the item's book: the last movement's time, not the day of the journal. `stock_cost_movement_guard` compares only with that place. The kernel has this rule for a held receipt that is booked later (`stock_require_append`, 0169: "Neither relief nor a mirror can book ahead of that entry", `stockAccounting.beforeFunding`); the added cost does not follow it.
- Scenario: 10 in at 8.00 on 30 May. Freight 12.00, bill dated 5 June, added on 10 June, all in stock: journal on 5 June. On 11 June the slip for goods taken on 31 May is entered (the time on a stock document is the person's own; May is open). I ran the product's own `freezeStockCosts` on exactly this: the take relieves 92.00.
- Result: May's cost of sales has 12.00 that was billed in June, and the stock account stands at minus 12.00 on 31 May. Totals agree again on 5 June, so neither the books check nor the trial balance says anything. Close May on 11 June and it stays.
- The same happens with a bill dated ahead of today: every take until that day carries a cost not yet booked.
- Fix: in the guard, or in `stock_require_append` for shipments, issues and reversals, refuse a movement whose company day is before the accounting date of an added cost of the item that it would carry (standing, stocked cents not zero), with the sentence that exists. An addition with nothing in stock, or undone, need not block.
- Test: the scenario above, refused; the same take on 5 June goes through at 92.00. One control that removes the check.

## Checked and right
- **Arithmetic.** I ported `stock_cost_trace` to whole numbers and compared it with a model of my own (exact fractions, the freight as part of the arrival from the start), with the product's `freezeReceiptCosts`, `freezeStockCosts` and `addedCostEntries` underneath: 3 seeds, 450 books, 18,000 steps, 2,225 additions, 648 undos, fractions of a unit, two items per slip, several lines per item, part returns, zero shares. No difference of a cent, no negative pool, no value on zero stock, nothing lost between stays and gone, debits equal credits throughout. That holds for the movements BATCH-257 has; see the join notes for the two it does not have.
- **Journal:** balanced, in the source entry's company and currency, claimed for the stock account; the stock fact and the asset line are the same number. Undo mirrors the stored lines, records included, on the same day, once (unique index), refused in a closed month.
- **Order:** void against add serialises on the company's books row; the plan is worked out again in a new statement after the locks. Items are locked ascending, then the books row, as in the stock posting; I found no opposite order in billing, voids or returns.
- **`stock_ship_relief`:** compared with 0169, its last definition in this base: only the added-cents arm, the renamed order keys and the count differ.
- **Rights:** both permissions are by name only, compiled and asked in the database under the policy lock; no grant for a role; helpers are revoked from both runtime roles; no EXECUTE beyond four entry points.
- **Price difference account:** not used here; the source filter (expense, other expense, no origin account) also keeps it out after the join.
- **Tax, currency, new account:** nothing decided. Generic; no industry word in runtime code. The AI drafter gets the same change kind.
- **Company without an added cost:** one empty index read per wrapped read; the approval bytes do not change.

## Not blocking
- Undo asks no right to read costs: `stock_cost_undo_plan` and the page tell the holder how much "leaves stock" and "leaves cost of sales" for goods whose cost is withheld from them. Say the bill's amount only, or ask `stock_cost_readable` for the lines. Goes well with the fixes above.
- The record says the random test covers "undo and void". `stock-cost-random` has no void, of a bill or an arrival; void is only in the race test. Correct the record or add the step.
- The random test and all others date every take today, which is why defect 2 was not met.
- A record's page counts the credit of a bill's own job under "parts" (reason `stock.%`) while the bill stays under "other cost": the total is right, "parts" can read negative.
- A design without the two acts can go live while costs stand: then the bill cannot be voided and the cost cannot be undone. It is refused in words, not silent; batch 258 guards the same thing for supplier credits.
- `inventory_value_costs` asks the withheld list per added fact and per movement of its item. Work out the withheld items once. An added and undone pair stays in every later stock read of the company.
- `stock_cost_trace` runs once per chosen line: 200 lines of one busy item replay its book 200 times. The 10,000-takes proof is one line, with a limit of 10 s; "0.2 s" is one measurement.
- The day of goods gone is the bill's day, also when they left later (the brief asks for it). The approver's text could say so.
- If the job a part was taken for is archived, the refusal comes at the confirmation, not at the review.

## Controls
All 27 `original` texts occur once in their file and remove the rule they name. The four re-pointed ORDER-SHIPMENT-BOOKS-1 controls and the UI-GAPS-1 one keep the same mutation. Missing: which charge is credited, and the day of a take against the day of the cost (the two defects).

## Join notes for BATCH-259
1. **Order.** This migration comes after 258's 0248 to 0253 AND after MERGE-RECORDS-1's 0254 and 0255. MERGE-RECORDS-1 replaces `inventory_book_history`, `inventory_value_costs`, `stock_books_reconcile` and `stock_ship_relief` whole. If it runs after this one, all four forget the added cents, silently: takes go out without freight and the freight stays on no goods.
2. **`stock_ship_relief`** here is 0169 plus the added cents. Rebuild it from MERGE-RECORDS-1's body, or items with a merge are refused (that one is loud). `mergeOut` and `mergeIn` also belong in the 'documentStock' order key of `stock_cost_movements`.
3. **`ledger_claimed_origins`:** never re-create it from this file. It would drop `supplier_credit_claims` and 258's two exclusions (`reason_code<>'stock.return'`, `<>'stock.takeBack'`). Add one arm to 0251's view.
4. **Goods sent back (258) break the trace's assumption.** In 257 an arrival is not taken back after a take. In 258 it may be, at the arrival's own cents. A 10 at 8.00, B 10 at 8.00, take 10, send back B's 10, then 12.00 freight on A: the trace answers 6.00 in stock with nothing on hand (run). It must end at zero when nothing is held: that rest is gone.
5. **Same example, freight first:** `stock_books_send_back` checks "worth nothing only when there are none" on movement cents alone. It sees 160 - 80 - 80 = 0 and passes; 6.00 stays on zero units and every later take of the item is refused. That check must add `stock_cost_shares`. The record's note ("refused until the cost is undone") covers only the arrival that carries the cost, not another arrival of the same item. Test both orders.
6. **Merged items.** The trace reads `mergeOut` as a take: freight added later to an arrival of the merged-away item goes to cost of sales though the goods are in stock under the other item (run: 0.00 stays of 12.00). Nothing refuses it: the merge has a decided outcome. Refuse arrivals of an item with a merge movement, in words, or follow the goods. The other way round is safe: `stock_book_merge` refuses an item whose own movement cents are not zero; give it a sentence.
7. An arrival of which a part went back is no longer offered at all (any reversal hides it). Say so on the page or allow the rest.
8. **UNIT-EXCHANGE-1, BOOKED-NUMBER-1, GREEN-TAG-1 and BOOKING-EDGES-1** replace none of this packet's functions or its view. (UNIT-EXCHANGE-1 and MERGE-RECORDS-1 both replace `inventory_document_receipt`; not this packet's matter.)
9. **COST-HIDDEN-1** asks for the whole set of reads behind "Inventory value"; this page asks for the reads of any one valued stock action in the bill's company. No clash in code. Test one person who fails the first rule: no "per unit before" and "per unit after" for them here either.
10. Reader rung 157 is taken in 258: use 170 (`STOCK_COST_OPERATION_READER`, two comments, the record). The shards 206, 207, 216 and the move of `owner-clicks-approval-form` to 250 need a new look: 258 has two shard jobs. Renumber the migration in 23 of the 27 controls and in the four ORDER-SHIPMENT-BOOKS-1 controls; recount CLASSIFIED and the table count 324.

## Not verified
No PostgreSQL run: races, plans, timings and the 27 reds are the lane's word. Defect 1 is by reading (the split legs in 0188, the unordered read in 0248), not by posting. The clicked journey was read, not run. The narrow screen, a screen reader, the browser suites and full CI.
