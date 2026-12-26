# MOVE-IN-BOOKS-1 — a transfer by hand in a company with stock in its books, and "Kept at" that can be put right

Status: BUILDING
CI tier: pending full
Branch `packet/MOVE-IN-BOOKS-1` from `packet/BATCH-274` 610cd3762. Critical: money and stock. Design for the read; (a) is not coded before the note. Cures row (10) of PROOF-3.
Trades: hire yards, workshops and vans, shops with a back store. No trade word in the code. Company B: same release bytes; outside the books a transfer posts exactly as today.

## What exists and is reused
- The neutral entry for a transfer by hand: `platform.stock_finish_legacy` (0104, last text 0164) writes facts, obligation and `neutralTransfer`. It runs only when the release's operation carries a `stockBinding`; the shipped "Post" (`inventory_transaction_post`) has none, so at commit `stock_movement_complete` (0299) refuses: INVENTORY_STOCK_ACCOUNTING_INCOMPLETE. Every reader of facts (0299, 0301, 0309) already takes such a transfer as neutral.
- COUNT-BOOKS-1's way to carry a person's yes for that same Post without a binding: `differenceApproval`, `stock_difference_permitted`.
- The engine that changes one link of a saved record: `setRelationEffect` (LINK-SET-LATER S1, S2): always a person's yes, revision, company, history row. No Customize change makes it and no page offers it.

## (a) The transfer
1. `inventory-posting-capability-executor.ts`: a transfer of a company in the books, whose Post has no binding, gets a yes like an adjustment's: same confirmation, own grant, effect `transfer`. Before it, Post says: "1 EA of X goes from MAIN to YARD2. The value of stock in the books does not change."
2. Next migration (0327), one function stated again from its last text (0164): `stock_finish_legacy` also takes the operation without a binding, only for `transfer` and only when `stock_difference_permitted` says yes. The rest of its text stays: two movements a line, sum zero, two places, not before the books start.
3. Value. A company has ONE stock account (`stock_accounting_companies`); no place has its own, and an item has one average over all places. So there is no ledger line, and value follows the quantity: 3 pumps at 4,000.00: 0 and 3 becomes 1 and 2, account 12,000.00 before and after. Value between accounts of two places cannot occur; it would need an account for each place, which is not asked here.
4. Undo is the transfer back: 0 and 3, 12,000.00, to the cent. A later shipment costs the same with and without the pair.
5. Closed day: the stock period (`INVENTORY_PERIOD_CLOSED`, a code today) is said in words, and a day the books are closed through is refused too, as a count is. Booked, reserved or missing stock: the refusals of today.
6. Closed in the real sign-in until opened by its own word, `stockTransfers` (`staff open-kinds`), asked in SQL and in the preview, as `stockDifferences` is.

## (b) "Kept at" may change after the first save
1. Carrier: the existing change `addBookingSlotTasks`, `linkStock`, gains one optional choice "The place may be changed later" (`placeChanges`). Apply makes one `setRelationEffect` operation for that one link, under the type's own update permission. Without the choice a release keeps its bytes. The other two links stay as they are.
2. The edit page of the record shows the link with its own button; its page names the old and the new place before the yes.
3. The link may be required: the compiler and the writer allow a new place for exactly this link, never an empty one (ADR-0052 §4, one sentence). New operation reader rung, so an older program refuses the release instead of skipping the check.
4. The check, in the write's own transaction, for whoever sets this link: stock keys of the item at both places first, then the record's row (ADR-0094 point 9, and the kernel's order). Refused in words when the unit is held, booked or out; when its stock still stands at the old place; when no stock of it stands free at the new one.
5. "Stands": with a number of its own, that number is at the new place. Without one, pieces are counted against the units kept there: the old place has fewer than its units, the new one more. An item that never moved in the company has nothing to rest on: the link changes freely.
6. So: first the transfer by hand, then the place. Between the two the page says where the stock is; a hand-over is refused meanwhile, as today. The place never changes without its stock.
7. Closed in the real sign-in: one row in `staff_member_closed_part` and one in `staff_part_waits`, last texts of 0325, same migration.

## For the design read
- Q1. (b) 5: where loose pieces of the same item, without numbers, lie beside the units at the old place, the change is refused though the transfer was made. I take the strict side and name it. Is that right?
- Q2. (b) 6 is two presses. One press that moves stock and link together needs a third custody phase in six SQL functions; I leave it out as the larger cure.
- No question for the owner: no new role, permission, ledger role, account or tax rule.
