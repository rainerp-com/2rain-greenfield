Verdict: ACCEPT
271178e580ce4ebeab807db824309c53374b9f63

# Round 2

Read: the difference since dda31655a up to cd58d9055 ("code final, round 2"), and the two commits after it. Those change only the record and the expected words of one control; the product code is the same. By reading only: I ran no test. The packet's own gates were still running when this was written, so the green run is still owed.

## The two blocking points
**B1, cost added later: done.** `stock_cost_trace` and `stock_left_with` are restated in `0304_direct_delivery.sql:149` and `:195`. My own calculation from the new text, with 5 on the shelf at 50.00 and deliveries at 80.00:

| Case | Shelf | Job |
|---|---|---|
| 1 delivered, 12.00 freight for it | 5, 250.00 | 92.00 |
| that freight taken back | 5, 250.00 | 80.00 |
| 12.00 freight for the 5 shelf goods, after a delivery | 5, 262.00 | 80.00 |
| one more delivery, then that freight taken back | 5, 250.00 | 160.00 |
| order said 75.00, arrival and bill 80.00, 12.00 freight | 5, 250.00 | 92.00 |
| two deliveries of one item (1 and 2), 1 of the second brought back, 24.00 for the second | 6, 342.00 | 80.00 and 92.00 |
| freight on the first of those two | unchanged | 92.00 on the first |

- The lane's test holds the same amounts, except the two rows with two deliveries beside each other: it tests one delivery of 2 with 1 brought back (342.00 and 92.00). The other delivery is skipped by `straight`, also when its goods come back, so the result is the same.
- What the customer brings back after the freight comes at 80.00 and the 12.00 stays spent. That is the existing rule for all goods.
- An arrival of which something went back to the supplier takes no added cost at all (existing rule in `stock_cost_receipts`), so an undone delivery cannot put freight on the shelf.
- `stock_left_with` returning 0 for a delivery is right: a delivery always leaves with its own arrival and never takes from what lay there.

**B2, RULE J: done.** `ordered-for-read.ts` says "over" of a direct line only for an archived record or a stage that only cancelling moves lead to, by the same function the press uses. Tested on a closed record ("delivered, needs 1") and a cancelled one.

## The smaller points
1. Figure told without the right: **done.** The press answers for the missing right before any figure, name or state, for the delivery and for the undo.
2. The same press twice at one moment: **done.** The receipt is read again after the wait for the stock locks, and when nothing is left to do.
3. Two people adding to one order: **done.** The order line, then the order, are locked before the write. A new line locks the customer's line first and then the order, which is also the press's order. Saving a line of the customer's record no longer locks orders.
4. Undo within one millisecond: **done.** The send-back is dated after the put-back of the same transaction.
5. `direct` required: **done.** It found one forgotten caller, `line-account-read.ts`, where the amounts do not change.
6. The record: **partly.** The placeholder is gone; Gates says "running".

## New faults
None that blocks. The restated functions differ from their last texts (0261, 0299) only in this packet's arms. No right, grant or company filter became wider; the new helper `stock_delivered_with` filters by company and is closed to the runtime logins. No test was weakened. All 18 controls of the packet match exactly once, as do all 998 entries on files this packet changes; the older ones on the two restated functions were moved to the new text.

Small, may wait:
- `afterItsArrival` (`document-stock-cost-inputs.ts:382`) now also runs for every ordinary return to a supplier, in every company. The answer is the same, but its `OR` and the cast on the item keep an index from being used, so it can read all movements. Ask it only inside a paired press, or write two reads.
- The lock for two people on one order and the order of the two halves of an undo have no control. The first has a test, the second has neither.

## For the joining lane
- **`ledger_entry_planned`: BATCH-271 has a newer text than this packet started from** (`0310_monthly_books.sql`: a payment to a supplier). Start from 0310 and add only this packet's arms. This packet's own text would take the payment to a supplier away again. The controls of LEDGER-ENTRIES-1 and of 0310 on this function must then point at the new file.
- **Number:** BATCH-271 uses 0304 to 0310, so this one becomes 0311 or later. The other restated texts (`staff_part_waits` 0303, `stock_cost_trace` 0261, `stock_left_with` and `stock_ship_relief` 0299) are still the last ones there.
- **Reader:** 227 and 228 are taken in BATCH-271 (budgets, monthly books, report charts). Take the next free one; MADE-PLAN-1 also asks for 227 to 229.
- **SHOP-STOCK-1 (a83fddc83):** `pick-list-read.ts:548` must pass `direct: l.direct`. The compiler now stops on it. With it, such a line is not on the pick list.
- **WAITING-STOCK-1:** the clash named in round 1 stands, and nothing here solves it. Goods for a direct line, and the put-back of an undo, must stay out of what is freed for waiting lines, and a direct line is never a waiting one. Otherwise every delivery is refused while somebody waits.
- **TAKEN-LINE-1, MADE-PLAN-1:** their calls of `lineStockPosition` must pass `direct`; the compiler shows each.

---

# Round 1 (at dda31655a)

Verdict: REVISE
dda31655a3996781dcf978c96bb2240f68301db5

Full review of DROP-SHIP-1 against base b07ff7aaa (packet/BATCH-270). By reading only: no test was run, so what is said about behaviour is derived from the code. No design read existed for this packet.

The act itself is sound: one transaction, both halves or none, the goods never free for somebody else, exact cents, average of the own shelf untouched. Two things must be repaired first. The first puts wrong amounts in the books.

## Blocking

### B1. Freight added later lands on the wrong goods
- **Where:** `db/migrations/0261_stock_cost_additions.sql:146` (`stock_cost_trace`), called at `:359`. `0304_direct_delivery.sql` does not restate it. The record lists carriage as staying out, but "add cost to stock" stays open for these arrivals, and nothing refuses it.
- **Why:** the trace follows added cents through every take by moving average. Since this packet a delivered slip no longer leaves at the average: it leaves at its own arrival's cents. The two rules now disagree.
- **Worked example 1, the delivery's own freight.** Shelf 5 at 50.00 = 250.00. One unit bought at 80.00 is delivered straight to Job 1. The carrier's 12.00 is then added to that arrival. At the slip the trace holds 6 units and takes 1: 12.00 x 1/6 = 2.00.

| | Shelf (5) | Cost of Job 1's unit |
|---|---|---|
| Now | 260.00 (52.00 each) | 82.00 |
| Right | 250.00 (50.00 each) | 92.00 |

- **Worked example 2, freight for the shelf goods.** Same goods; 12.00 of freight for the 5 shelf units is entered after the delivery. Now 2.00 goes to the customer's job and the shelf stands at 260.00. Right: the job stays 80.00 and the shelf is 262.00. So ordinary freight goes wrong too, for a company that uses this part.
- With an empty shelf the first result is right, which is why a simple trial would not show it. The money test adds no cost at all.
- **Smallest repair:** in 0304, restate the last text of `stock_cost_trace`. An issue whose confirmed grant line names `deliveredWith` takes the whole share when the traced receipt is its own arrival's line, and nothing of any other receipt. The branch that hands out the rest when nothing is held (`held[own]=0`) must leave such issues out as well. A customer's return must still bring that share back.
- Refusing in words to add cost to such an arrival cures example 1 only. Example 2 needs the trace either way.
- **Proof wanted:** both examples on PostgreSQL, a customer's return after example 1, and one control.

### B2. The order's page tells people not to do what the press correctly does (RULE J)
- **Where:** `apps/web/src/ordered-for.ts:240-241`, fed by `says()` in `packages/postgres-provider/src/ordered-for-read.ts` (the `on.arrivalStates` test).
- **Why:** the new sentence for a direct line says "it cannot be received like this: open that record again, or take the line off this order". It appears whenever the record is not at an `arrivalStates` stage. That list is worked out from "no move leads on", which is a guess from the design's shape. The press rightly refuses only a stage that is marked as cancelling, or an archived record, and the lane's own test delivers to a closed Job 2.
- **Worked example:** Job 2 is closed; 1 unit at 80.00 is on its way to its customer. Somebody follows the page and takes the line off. The arrival then goes to the shelf: stock 330.00 instead of 250.00, cost of sales 0.00 instead of 80.00, and the unit is at the customer.
- **Smallest repair:** for a direct line, say "over" only where the press refuses (archived, or `cancelledStates`); otherwise use the ordinary 'delivered' words. One test on a closed record.

## Smaller points (same round, none of them moves money by itself)
1. **A figure in a refusal.** `packages/runtime/src/semantic-operation-gateway.ts` `#pairedPress` calls `readPairedPress` with `named: false` before it refuses for the missing right. `requireNeeded` (`packages/postgres-provider/src/direct-delivery.ts:421`) then answers "still needs 2, not 3", or that the record is cancelled, to somebody who may receive but not take. The order's page withholds that same figure. The comment "before a figure is worked out" is not true. Repair: when not `named`, refuse for the right before `requireNeeded`.
2. **The same press twice at the same moment.** `openPairedPress` (`direct-delivery.ts:730`, `before`) looks for the stored receipt before it waits for the stock locks, and not again after. The second request, or a retry while the first still runs, waits, finds the arrival posted and ends in an error, although the delivery was done. Nothing is doubled. The comment speaks of a lock on "the press's own key"; there is none (`begin_record_writer_attempt` only inserts a row). Repair: read the receipt again after the locks and answer 'done'. The present test presses twice one after the other.
3. **Two people adding a line to one order.** `directOrderMixed` takes `FOR NO KEY UPDATE` on the order after the line's writer already holds it `FOR SHARE`. Two at once can deadlock, and PostgreSQL ends one. It is taken for every live order in such a design, also one without a direct line. Repair: take the order's row before the line is written, or only when a direct line is involved.
4. **Undo, order of the two halves.** `afterItsArrival` puts the slip after its arrival. In the undo, put-back and send-back can share one millisecond and then sort by a random ID. Rare; the same bump would settle it.
5. **`direct?: boolean` is optional** in the input of `lineStockPosition` (`packages/canonical-model/src/line-stock.ts`). A caller that forgets it silently treats the line as one to take from the shelf. Make it required: three other lanes add such callers (see the joins).
6. **The record is not finished:** the literal line `GATES_PLACEHOLDER`, "IN PROGRESS", and a last commit without "BUILT".

## Checked and sound, by reading
- **Together or not at all:** receive, make the slip and post it run in one transaction without savepoints. A closed month, a refused line or a stop undoes all. The review is the same run, undone, and the yes binds the figures of both halves. All other operations that receive or send back go through the same door.
- **Nobody else can take the goods:** the stock locks of both halves are held before the first one posts. Two people at once give one delivery.
- **Cost:** receipt +80.00, issue -80.00, the same cents in TypeScript and in SQL, which compares them again. The average of the own shelf stays. A later price change does not reach back. Lot and serial numbers and a line in another unit are refused in words. A supplier's bill at another price behaves as for any received goods.
- **Books:** two balanced entries on the arrival's day. `stock_books_claims` with one claim per posting is safe for its readers, which match by transaction and digest.
- **Bill and invoice:** part deliveries count as delivered; more than the line needs is refused; the invoice bills what the slip took, once.
- **Undo:** whole delivery only, at the original cents, once. Refused after the customer's invoice or the supplier's bill is issued, and after a part came back, with the way out in the words. A customer's return comes to the shelf at its own cost and can then go back to the supplier.
- **Shelf and holds:** a direct line is never held or offered by Take. Marking it lets its hold go, and is refused while a live order brings it.
- **Paper:** the slip's new link "Delivered with" names an arrival line and carries no price. Only columns the owner chose are printed.
- **Rights:** each half asks for its own right. Closed in the signed-in Builder until `directDelivery` is opened by name.
- **SQL:** `ledger_entry_planned` equals its last text (0273) and `staff_part_waits` its last text (0303), apart from this packet's arms. `stock_ship_relief` wraps the last text (0299) and falls back to it unchanged. The other changed functions in the schema snapshot are earlier lanes of the batch, newly written down.
- **Company B:** without the part nothing is read or written differently; the rule pins did not move.
- **Controls:** all 12 match exactly once. The 986 entries of all manifests that name a file this packet changes also match exactly once.

## For the joining lane
- **WAITING-STOCK-1: a real clash, and git may not show it.** It holds what an arrival or a put-back frees for the line that waits longest, inside the same posting (`inventory-posting-service.ts`, `freeing`). In the act that takes the just-arrived unit for another job, and the slip then finds nothing free: every delivery is refused while somebody waits for that item. The undo has the same clash between put-back and send-back. Leave goods for a direct line, and a put-back made by the undo, out of `freeing`. In `waiting-stock.ts` never choose a direct line as a waiting one. Test: Job L waits for 1 from the shelf, 1 is delivered to Job K; expected: delivered to K, nothing held for L.
- **TAKEN-LINE-1:** `holdSavedLine` calls `lineStockPosition` without `direct`, so saving a direct line would hold shelf goods for it. Pass `direct`, also in `line-stock-out.ts`. "Still to come" at Close, and "take it off the order", now meet direct lines too. Both lanes change `ordered-for-read.ts`, `ordered-for.ts`, `line-stock-hold.ts` and the gateway.
- **SHOP-STOCK-1:** `pick-list-read.ts` calls `lineStockPosition`; without `direct` the pick list sends somebody to the shelf for goods the supplier brings. Both change `inventory-posting-service.ts`, `line-stock-draft.ts` and `staff-open-kinds.ts`.
- **MADE-PLAN-1:** reader 227 is used by both lanes (it also takes 228 and 229), so one must be renumbered. `made-plan-read.ts` calls `lineStockPosition` as well.
- **MOVE-IN-1:** reads and writes `stock_books_claims` by transaction, which fits the new key. B1's restated `stock_cost_trace` must keep opening stock as an ordinary receipt.
- **COUNT-BOOKS-1:** already in the base (0299). A later change to its `stock_ship_relief` must go into `stock_ship_relief_average`, or it overwrites the wrapper.
- **Migration number:** SHOP-STOCK-1, MOVE-IN-1, MADE-PLAN-1 and LOOSE-ENDS-271 also use 0304. Whoever comes last takes the then-last text of `staff_part_waits` and `ledger_entry_planned` and adds only its own arms.
