Verdict: ACCEPT
ab7927c5ab8d461e8eb02fc9779e49152c1a2aad (difference since ea0a17b8c, without the files of BATCH-276 at d48331af3)

Read with git only. I ran nothing, so test results are the lane's; the figures below are worked through the code by hand.

Nothing blocks. All four join points, the lock order and the refusal at the review are cured.

## Restated functions against their last text

I compared each function that 0348 states again with its latest text in the files before it. Only the intended lines differ.

- `stock_finish_lines` and `stock_finish_plan` start from 0330, `stock_cost_taken_keep` from 0334, `staff_member_closed_part` from 0347 (one row more). No row of 0342, 0345, 0346 or 0347 is lost.
- `bill_issue_exact_review`, `open_item_post_claim_plan` and `open_item_post_claimed` start from 0317; the void from 0182, `bill_claim_complete` from 0181, goods back from 0248 and 0250, `delivery_undo_hold` from 0311, the guards and facts from 0261, `stock_books_reconcile_movements` from 0309, the staff form from 0277. None of them was stated again in 275 or 276.
- `stock_books_reconcile_additions` came by a rename in 0288. Its text here is the one I read by hand at ea0a17b8c.
- `ledger_mark_copied`, `stock_cost_review` and `stock_cost_undo_plan` are wrapped, so 0338's, 0331's and 0330's texts stay whole underneath. The new names are closed to the runtime roles.
- Reader 256 and migration 0348 are free.

## The points of note a7c3dc355

1. **Shop and department (0348:1306-1346).** The part that is gone is grouped by job and by the mark each take was booked with. 10 in at 12.00; North took 2, South 1, no shop 1; bill 13.00: stock +6.00 (78.00 on 6), North 2.00, South 1.00, no shop 1.00, together 10.00. Bill 11.00: stock 66.00, and -2.00, -1.00, -1.00. The void mirrors the entry with its marks: each shop is back at its old figure.
2. **Proof of the marks (0348:878).** The bill's own claim names the items (`taken_from`), only when there is a difference, and only a mark one of those goods carried is accepted. The claim is written before the entry, in the same transaction. A job is still asked as before.
3. **Sections (0348:835).** The cents come from the fact's own `gone`, for each line and in either direction, not from the entry's total. Sections 24.00 and 12.00 become 26.00 and 13.00, the job 39.00; after the void 24.00, 12.00 and 36.00. Two lines in one entry, -10.00 and +10.00 on another lot nobody used: 22.00, 11.00, 33.00.
4. **Finished goods with two shops (0348:746, 757).** What belongs to goods the job makes itself is taken off only on its own shop, once. Parts 120.00 + 10.00 for North, own goods 100.00 + 5.00 for South: 235.00 on the job, 130.00 goes into the new piece, all from North, and 105.00 stays with South.
5. **Order of locks (0348:411-413).** Items first, then the order, then the arrival. Receiving takes items, then the order. The race test now uses one order in both directions and checks that nobody holds the order while waiting for the item; the control turns the two lines around. End figure: 10 pieces, 120.00 + 7 x 1.00 = 127.00, as the test says.
6. **Cheaper after finishing (0348:1342).** The review counts what the job still holds by the same sum as the guard at commit. 20 in at 12.00, 10 used, finished with 120.00, bill 11.00: 0.00 - 10.00 is below zero, refused before the yes, in words with the way out. Dearer: 10.00 stays on the job, stock 130.00 on 10.

## Books and stock value, step by step

10 in at 12.00, 4 gone (2 North, 1 South, 1 without a shop), 6 here:

| Step | Stock | Cost of sales | Clearing | Payable |
|---|---|---|---|---|
| Received and taken | 72.00 on 6 | 48.00 | -120.00 | 0.00 |
| Bill at 13.00 | 78.00 on 6 | 52.00 | 0.00 | -130.00 |
| 5 sent back at 13.00 | 13.00 on 1 | 52.00 | 65.00 | -130.00 |
| Supplier credit 65.00 | 13.00 on 1 | 52.00 | 0.00 | -65.00 |
| Credit void, goods taken in again | 78.00 on 6 | 52.00 | 0.00 | -130.00 |
| Bill void | 72.00 on 6 | 48.00 | -120.00 | 0.00 |

Every row adds up to 0.00, stock in the books is the stock value, and the last row is the first.

## Build in (no round)

- **Tests owed.** `bill-price-places.test.ts:78` says "North is gone from every list since", but no line archives North. So nothing goes red when the new half of `ledger_mark_copied` is missing: with a living shop the entry passes the ordinary question. Archive North after its take, then issue and void a bill; red without 0348:882-889 (`ledger.dimensionUnavailable`). It is money and books, so with a control.
- One test with a shop's mark through the whole table above (send back, credit, take in again, void). The parts are proven apart today, not together.
- The record is still the old one: status BUILDING, migration 0328, 0325 for the closed part, locks "order, then the items" (now the reverse), `bill_price_choice` (now `bill_price_chosen` and `bill_price_follows`), and neither the ruling "unbilled goes back first" nor the list of functions on the merged tree nor the gates with counts.

## Filed

- A credit line by line (0338, 276) on a bill with a price difference is always refused, because the lines say 130.00 on the clearing account and the entry 120.00 there. That is safe, but the words say "booked on more than one account ... correct it with a journal entry". Better: send the goods back, or enter a credit note without lines. It is closed in the real sign-in for now.
- Unchanged, for the owner: a bill dated before its goods; goods back before the bill; a cheaper bill after finishing (way out: bill at the received price and a credit note); the last piece that cannot go back after use at an average.
- A dearer bill after finishing stays in cost of sales on the job, as freight does.
