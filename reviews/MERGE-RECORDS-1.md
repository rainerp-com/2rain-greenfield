Verdict: REVISE
80ec8fb961bdea13cdcc673ce31c28ae5c60167b

Round 2. Read: the packet's own commits after 2a352527d, without the two merges. Work was by reading, plus pure functions in my own folder. No PostgreSQL and no control was run. The older controls still being repeated are not counted against the packet.

## Blocking defects

### 1. Time that is running but not yet due counts as billed
`packages/postgres-provider/src/record-merge.ts:664-672` (`unbilledTime`) and `:677` (`stillOut`).

A record in its last stage under a price rule passes when `unbilled` is 0.00 now. Whether a unit is still out is asked only when `atEnd` is set, so only for rules billed "Once, when it has ended". `nothingDueYet` is not looked at.

Scenario: a rental order under a rule billed every 28 days, 100.00 a day. The unit went out 20 days ago and is still out. The order is pressed Closed, which nothing on the reference design refuses. 2,000.00 is used and nothing is billed.
- I ran the billing engine's own functions on this case: the period is not closed; the cell is `unbilled "0.00", nothingDueYet true, atEnd null`; the condition above takes it as billed and never asks whether the unit is out.
- The customer is then merged away. The preview names nothing. On day 28 the invoice cannot be made, because its customer is archived.
- The same happens with "Every 7 days" and "Every month", and with an agreed end that is still ahead.
- The same gap without any price rule: a closed record that names the customer and still has a unit out is never asked. `databaseGuard` asks about bookings only for the duplicate itself.

This is point 2 of the round-1 ruling ("charges not billed: block, also when the order is closed"), and the owner bills rentals at least every 28 days. Restoring the customer repairs it, but nobody is told to.

Fix: treat `nothingDueYet`, or service that has not ended, as open for every schedule. Ask the live-booking guard for every finished record that names the duplicate, with or without a rule.
Tests: 28-day rule, closed on day 20 with the unit out: named. Same order returned and billed: passes. Closed order without a rule and with its unit out: named. One control that removes the new question.

### 2. The way out for returned goods is itself refused when stock accounting is on
`apps/web/src/record-merge.ts:228`, `packages/postgres-provider/src/inventory-posting-error.ts:108`.

The preview and the refusal both tell the person to record goods that come back "with a stock adjustment" on the part that stayed. A company with stock accounting refuses every adjustment: `stock_check_fresh` (last body `db/migrations/0164_stock_books_ship.sql`) allows only receipt, transfer and shipment. `test/postgres/stock-accounting-rails.test.ts` proves it: "an enrolled company refuses a valued adjustment before append".

Scenario: stock accounting on, 10 of the old part shipped at 4.00 each, the old part merged. Three come back. The return is refused and points to an adjustment; the adjustment is refused with "Valued stock posting is unavailable". A receipt would credit goods received not billed, not cost of sales, so 12.00 lands on the wrong account. The merge cannot be undone once stock has moved.

Each refusal is loud, but the sentence a person approves before an irreversible step is untrue in exactly the companies with costs in their books. Nor does it say that the old cost is not restored; only the packet record does.

Fix, either one: (a) land the return on the kept part at its frozen cost; or (b) when the company has stock accounting and a past shipment or receipt could still go back, refuse the merge or say plainly that such goods cannot be taken back into stock today. In both companies say that the old cost is not restored.
Test: in an enrolled company, merge, refuse the return, then carry out what the sentence says and see it post. No test follows the advice today.

## Round-1 defects
1. Held deposit: closed. Held money counts as finished only when void. Page test and control exist.
2. Not billed: closed for Collect, bill buttons, built-in orders and supplier-bill receipts. Time under a price rule: only partly, see blocking 1.
3. The merged record and its own lines: closed.
4. A line's stage hiding its document: closed; every parent is judged.
5. Goods that come back: refused in words at the one kernel check, so whole, part, supplier return, correction and count are all covered. The way out fails, see blocking 2.
6. Same moment: closed. Text-id writers share one lock with the merge; billing drafts hold the customer. Two-connection tests exist.
7. Probable duplicates: closed. Only readable fields are compared; unreadable groups are dropped; the 1.5 s bound is a real statement limit.
8. Base: closed, see SQL below.

## Every kind of claim
- Blocks: open items and part payments; credits left; unapplied receipts and payments; held deposits; receipts not billed; shipments not billed; reservations and holds; drafted stock documents; counts of either part; moves waiting for approval (the record is not in a last stage); card payment in progress (its invoice is open); charges due now; bookings on the duplicate itself; a clock running on the duplicate itself; agreed prices and price lists.
- Blocks as unknown: linked records of types without stages; more than 100 finished charged records; charges the person may not read.
- Slips through, blocking: charges of a running period, and units out on a closed record that names the duplicate (blocking 1).
- Slips through, listed as a gap or harmless to money: signature requests, customer links, workflow schedules, saved filters, pay-rate rows. The record names signatures, workflows and filters; it should also name customer links and pay rates.
- Clocked time on another record: not billable on this base; it needs its own term at the join, see BILL-TAKEN-1 and HOURS-TO-BILL-1.

## SQL
The thirteen replaced functions were compared with their last bodies up to 0236: each is that body plus the merge branch, nothing lost. No new GRANT. The merge takes the exact opposite of each outgoing cost per location, so cents are kept, also after a part return. Negative stock is refused by name.

## Non-blocking notes
- `unbilledTime` runs in the preview only, not again under the locks in `prepare`: a window of seconds.
- `unbilledReceipts` compares received with billed only: 10 received, 2 sent back, 8 billed blocks for ever, with no way out said.
- `unbilledReceipts` returns "nothing open" when the receipt link cannot be found; by the ruling, unknown should block.
- An accepted quote not yet raised into an order counts as finished; Raise refuses later, in words.
- A merge with stock and a text-id writer waiting for the item row can deadlock; PostgreSQL ends one and nothing is lost.
- The record claims 20 controls; the file has 19.

## Controls
The 19 read genuine: each removes what it names. In all evidence files, the 63 `original` texts I could match to this packet's SQL and `record-merge*` files each occur once. Missing: a control for `unbilledLines`, for `unbilledReceipts`, and for the writer side of the lock (`holdNamedRecords`).

## Join notes for BATCH-258 (read against BATCH-257 at 8226b1899, which ends at 0245)
RETURN-PART-2 and GENERATE-POOL-1 were not in BATCH-257 at that commit.
- Numbers: 0237 and 0238 are taken. Renumber above 0245, but BELOW SUPPLIER-CREDIT-1's files (see there).
- BOOKED-STOCK-1 (0242), SILENT: it restates `stock_movement_complete` with one more line, `PERFORM north_star_internal.booking_stock_keep(...)`. This packet's body lacks it. Renumbered above 0242 and left as it is, it removes the protection of booked units for every sale, slip and transfer. Add the line. Test: 0242's own refusals, and a merge of a part with a unit out refuses in words.
- SUPPLIER-CREDIT-1, SILENT: its 0239 renames `inventory_reviewed_movements` and `stock_book_document` to `_v7` and wraps them; its 0237 restates `stock_books_reconcile`. If this packet runs later, it overwrites both wrappers and the reconciliation. Run it first; then write `stock_books_reconcile` once with both branches. Text conflicts also in `document-stock-cost.ts` and `document-stock-cost-inputs.ts`. Test: send goods back, take them back, merge, reconcile to zero.
- RETURN-PART-2: restates `stock_return_within_issue` and `inventory_part_return_matches`, none of the thirteen. Its 0237 and 0238 need new numbers. Test: return to another place, then merge: quantity per place and value exact.
- LOT-SERIAL-2 (0244): refuse in `readMergeStock`, `record-merge-stock.ts:301`, beside `stockUnit`: a new guard when `item_tracking` differs, and one when either part is tracked by lot or serial. Merge movements carry no number, so `enforceTrackingNumber` in `assertPostingMasters` refuses them, but the page would show the general "stock value" reason. Read both modes under the same row lock. `inventory-posting-service.ts` conflicts there: keep both the tracking read and the merged-item sentence.
- CREDIT-PART-1 (0241): wraps `open_item_post_facts` and `open_item_post_plan`; this packet restates neither. Test: a credit half used blocks; used up, it passes.
- SHARED-NAMES-1 (0240): `record-labels.ts` conflicts. Keep `{ acceptNamesOnly: true }` for `readRecordLabel`, but NOT for `readableLabelFields` and the duplicate list. Test: a names-only holder sees no code and no probable duplicates through it.
- BILL-TAKEN-1 and HOURS-TO-BILL-1 make `target.lines` of a bill button one of three kinds: `relation`, `taken`, `time`. `unbilledLines` (`record-merge-owed.ts:146`) reads `relationId` and `amountFieldId`, which only `relation` has in full, so type checking should fail there. TRAP: the quick repair, skipping the other two kinds, is SILENT and lets unbilled goods and hours through. Leaving them unread blocks such records for ever.
  - `taken`: per slip line, what is still out (`stock_line_out`) against the live issued claims of that `quantity_line_id`; the line-level `billed()` answers yes after the first part bill. Test: 10 ordered, 4 taken and billed, 6 taken later and not billed, order closed: blocks.
  - `time`: the ended time entries of the record without a live issued line, by the supply keys `docgen-time.ts` reads (`open_item_supplied_by_key_prefix`). Test: a finished job with 3 unbilled hours blocks; billed, it passes; a running clock on it blocks.
- MARK-SENT-1 (0243): own tables, no shared function. Test: an invoice marked sent and still open blocks.
- GREEN-TAG-1: restates `booking_move_open` only (its 0237 and 0238 need new numbers). `record-writer-transaction.ts` conflicts: keep both `joinRecordWrites` and its `hostWrites`, `writeTogether` and `writerConnection`; the merge's record write must still join the stock posting's transaction. Test: force a failure after the stock moved; neither the stock nor the archive stays.
- SCHED-3A (0245), GENERATE-POOL-1: no shared SQL function seen. Test: a schedule or pool that names the customer after the merge is refused in words.
- Regenerate `db/schema.snapshot.json`; `module-runtime-interpreter.ts` and `plain-refusals.ts` conflict with BATCH-257 as text.

## Not verified
Anything on PostgreSQL: the two-connection tests, the timing on 10,000 records, the controls red and restored. How a deadlock is worded on the page. The siblings' code beyond the functions and files named above. Whether BATCH-257 changes after 8226b1899.
