Verdict: REVISE
24166b6de7cd596128d884f4e499702cdaac45b6

Read against the code at that commit with git only; no test was run. Examples use the design's own set-up: tax A 5 % claimed, tax B 7 % not claimed, 10 parts received at 12.00. The rule and the entries are right. The five points below are cases round them that end in a dead end, a leaked cost or a wrong claim.

## Points

1. **Goods that went back before the bill lock the bill out for ever.**
   - Case: 10 came at 12.00, 2 broken ones go back unbilled, the supplier bills 8 = 96.00, A 4.80, B 6.72. Refused `billPrice.goodsBack`. The same bill without B passes today. Also: 6 billed, 1 of the rest goes back, then the bill for the last 3.
   - Place: `bill_price_plan`, 0348:1367. The way out in PRICE_SENTENCES (`packages/canonical-model/src/stock-cost.ts`) is "bill at the price it came in at, enter the difference as an ordinary bill". This bill IS at that price; its tax cannot go on another paper. A return cannot be undone when the goods are really gone.
   - Smallest cure: ask `goodsBack` only when the PRICE differs. For tax alone the trace (0311) already works: goods sent back take nothing, the whole 6.72 lands on the 8. The total is always right. If goods were taken before the return the split is a little off (3 taken, then 2 back: 2.02 to cost of sales, where 3 of 8 would be 2.52). Say so in the design, or weigh by the units that stayed.

2. **A bill dated before the goods: do not keep the refusal for tax alone** (the design asks the reader).
   - Case: bill dated 29 November, goods in on 2 December. With claimed tax it passes today. With B it says to date the bill 2 December. That is a false day on a supplier's paper: it moves the due date, and the claimed 6.00 falls in December's tax report instead of November's.
   - It also breaks a neighbour: BILL-FIRST-1's accepted rule R1 lets the paper keep its own day when the arrival stands on a later one. Every such bill with unclaimed tax would be refused.
   - Place: `bill_price_plan`, 0348:1368.
   - Smallest cure: ask `beforeGoods` only when the price differs. The entry already debits the clearing 120.00 on the bill's day, before the arrival; 8.40 on stock is the same kind of early cent, and `stock_cost_movement_guard` is not hurt by an earlier day. Say openly that stock shows 8.40 without goods for those days. Test across a month end, with the stock reconciliation run for the days between.

3. **The hidden split has no place in the list of functions, and the code as it is would show it.**
   - Case: B with 3.36 on Job 7. A person who may enter bills but may not read costs, or may not open Job 7, reads the received price, stock and gone, and "Record <id> 3.36".
   - Place: `platform.open_item_issue_posting_review` (0297:472) and `platform.open_item_post_preview` (0322:351) hand the runtime the whole plan: `priceDifference` and legs with `costObject`. `bill-price-words.ts` prints what it gets, because until now only a person with the cost right got any (its comment, lines 8-12). `open-item-capability-executor.ts` (about 3119-3250) prints a row for every leg. Neither function is in the design's list, and the design names no place where the cost right is asked.
   - Smallest cure: take the split out in the database AFTER the digest is made: without `stock_cost_readable` for every arrival of the bill, no `priceDifference` and one row "Goods on this bill". With the cost right but not the right on the job: the amount on "a record you cannot open", never its id. Add the functions restated for this to the list, cover the second caller of the preview (executor, about 4069) and the review of BILL-FIRST-1. Test on the raw answer, not on the page.

4. **"Send back 6 on this line and the rest on another" cannot be done in one return.**
   - Case: 10 came, bill 1 for 6 and bill 2 for 4, both with B; 8 go back. The person follows the sentence, puts 6 and 2 on two lines of one return, and gets `stockAccounting.incomplete`.
   - Place: `stock_books_send_back`, 0261:1002-1004, refuses two lines that undo the same received movement.
   - Smallest cure: the sentence and the design say "the rest on another return". Each return then has its own credit, which is also what `taxTwoBills` (0317) needs. Test it through to both credits.

5. **Where the credit finds "the part that was not claimed" is not said, and the nearest source is wrong.**
   - Case: a company without a number for tax B. The code stores the line's own percent as 100 claimable, yet all 8.40 is unclaimed because there is no registration. 4 go back: by the line's percent the credit claims 3.36 back, finds no tax account on the bill and stops with `supplierCredit.taxAccount`. That credit can never be issued.
   - Second case: two lines with one tax and different claimed shares. The bill's total ratio gives each line the wrong part.
   - Place: `tax_compute_credit` 0317:309-395; the right weight is in `tax_allocate_printed` (0317): 100 unclaimed without a registration, else 100 less the line's percent.
   - Smallest cure: write that rule into the design, for each returned line, never above what the bill itself left unclaimed. One test for each case.

## Take along (the builder can do these without another read)

- **Credit, rounding.** Two running totals can give a negative part. B claimed by half, credits on 0.10 and again 0.10: the second gives tax 0.00 and claimed 0.01, so unclaimed -0.01. Keep the claimed part between 0 and the tax given back.
- **Credit, amounts.** `creditedMinor` / `credited_minor` must hold price plus unclaimed tax. Otherwise the 3.36 of G2 lands on Price difference (`open_item_post_credit_plan` in 0330, CHECK in 0248, `supplier_credit_complete`).
- **Credit, second check.** `open_item_post` (0317) compares only the tax when it computes again; compare the claimed part too, now that they can differ.
- **Cancel to 0.00.** Skip such a line in `bill_price_plan` (the cost fact may not be 0), compare price plus tax in `bill_price_agrees`, no `priceDifference` when every line is 0. The void's item lock (0348:493) must see tax as well as price.
- **Two bills on one arrival.** Goods leave at the MEAN of the bills (`stock_receipt_position`), not at one bill's cost. 6 at 12.00 and 4 at 13.00, both with B: 77.04 and 55.64. 6 go back at 79.61, the credit is 77.04, 2.57 stands on Price difference until the other 4 go. Correct the sentence in "Undo". Fix the choice between bills with equal rest (lowest id); without tax keep today's choice.
- **Units left on a bill** = what it settled, less its own returns, plus those taken back. The return page still offers the whole arrival; only the guard knows the limit.
- **`open_item_post_claimed` needs more than three lines.** It locks items only for lines with another price (0348:411) and reads the tax after the locks (418). The tax must be on the claims before the item lock and again on the fresh facts, and in the settlement (437-443).
- **Archived job.** "Restore the record" may need somebody else. Prefer to let the tax share go to the archived job: the take names it already. If not, keep the refusal and say who can help.
- **`ledger_mark_copied`** exempts marks today, not the record itself. Widen it only for this claim, and only where nothing but tax goes to that record; another price keeps asking for the right.
- **After-effects to say openly.** Every bill with unclaimed tax now gets the price road's: a take dated before the bill's day is refused (`billPrice.beforeBill`), and the void is refused once goods left (`stockLeftSince`).
- **"Issued at another price"** (`creditOtherPrice`, 0394:79-80) would be said of a bill where only tax was added. Give it its own words.
- **Joining.** 0430 must be restated from whichever text is last then: BILL-FIRST-1 adds `movements` to the same INSERT in `open_item_post_claimed`, MADE-COST-1 rewrites `stock_finish_plan` round `stockFinish.taxed`. All can be joined; an older copy would wipe the neighbour's work. Add one test "bill first, tax not claimed, all in one transaction".
- **Controls pinned to text that changes:** `MAKE-STOCK-1.expected-red.json:440`, `SALES-TAX-T7A.expected-red.json:112`, `BILL-PRICE-1.expected-red.json:165,202,431`.

## Right as it stands

- Entries A to G, to the cent, and each balances; 3 x 3.33 at 7 % is 0.24, 0.23, 0.23; a printed 8.41 goes in whole.
- One fact for each line holds price and tax once. The tax evidence, the tax report's source and the payable total do not change. Match evaluation reads only the clearing cents, so it keeps its meaning.
- D and E: "Add cost to stock" reads only expense lines, so a goods bill's share in cost of sales cannot be added a second time; dropping the two "taxed" checks counts nothing twice.
- Bills already issued, expense lines, own equipment and companies without stock books stay as they are.
- A closed month and another currency are refused as today. The CHECKs of 0174 already allow the tax beside a lower price.
- Lock order: bill, tax, items ascending, order, arrivals. It fits receiving, voiding and returning.
- The ADR amendment as planned (goods, freight, made goods; four things left open; no rates, nothing on which tax may be claimed) is what the owner approved. Its text is not written yet: it must replace "tax that is not claimed back" under "Unchanged and still refused" of 2026-12-26, and the "open: accountant pending" of 2026-12-11.

## For the owner

No new right, grant, table or opened function is needed, also not for the cures above. The one thing to tell them stands at the top of the design: a tax share can land on a job the person entering the bill may not open. It holds only with the cure of point 3.
