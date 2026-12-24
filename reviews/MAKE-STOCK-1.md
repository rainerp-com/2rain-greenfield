Verdict: ACCEPT
2fc0354dbb375acc9dcda2022a87571d3acddb5f

CODE REVIEW, round 2. Only the packet's own changes since cbf01e1bd3 (round 1: REVISE). By reading and by hand; nothing was run, and no CI run was found for this branch. `M` = db/migrations/0272_stock_finish.sql.
Both blocking defects are closed at the cause. No silent defect of medium or higher severity found. The packet record was not brought up to date: owed at the join (below).

## Blocker 1, an undone finish locked the item: closed
- M `stock_finish_unbook` no longer takes the place at the end of the book. The minus stands one millisecond before the undo's own goods, on their date; if anything else of the item stands at or after those goods, it is refused in words (`undoMoment`). The review refuses the same case earlier (`checkCostOrder`).
- The review's replay (`document-stock-cost-inputs.ts`) now puts the same minus at the same place, instead of leaving the addition out. Both sides read one book.
- By hand, parts 80.00 and a bill of 45.00: in 1/0.00; cost 1/125.00; undo 1/0.00; goods out 0/0.00; finish again 1/0.00, 1/125.00. Taken at 125.00: 0/0.00. Put back: 1/125.00. Second undo: 0/0.00. No row holds 0 units and a value.
- Another one bought for 100.00 in between: 2/225.00, minus 2/100.00, goods out 1/100.00.
- Test `stock-finish-again`: walks the book row by row, reads Inventory value, takes, puts back, undoes twice, merges; also with a serial number and a lot. The control on the place (`finish-undo-place`) reddens it.

## Blocker 2, a later cost stayed on other goods: closed
- M `stock_finish_undo_plan` refuses while another added cost stands on the finished line (`costAdded`), also for a finish of 0.00.
- By hand: B 100.00, A 125.00, late bill 10.00 on A: 2/235.00, undo refused. Cost taken out: 2/225.00. Undo: B 1/100.00. The bill's 10.00 is back on the job when it names it, so A finished again goes in at 135.00.
- A late cost on B does not block the undo of A, and stays on B: correct. Tested alone and with another one on the shelf; control present.

## Small points of round 1
- **S1, what the job made:** closed. `stock_finish_kinds` = the item named now, plus every item of a finish that still stands. 400.00 less 160.00 holds 240.00, three to finish, one gate at 80.00. Test and control.
- **S2, journals:** closed. Number and amount only with `ledger_may_read`; otherwise `withheld`, in the confirmation, on the page's data and so for the assistant. The digest is worked out for the same person at the review and at the write. Test and control.
- **S3, taxed bill:** closed, refused in words, asked of each bill that still counts; a voided one does not block. Test and control. Whether tax belongs in the cost stays with the owner.
- **S4, controls:** both missing ones are there (`finish-review-binds`, `finish-day-before-cost`). All 24 control texts occur exactly once at this head.
- **The two shared changes:** narrowed. Only the one line made from the record itself reads its links (`readsLinks`); every other button that makes lines is as before, tested. The probe for a later link is asked for the item link only, tested by call count. **But neither is named in the record**, as the brief asked.
- The sentence "Not counted" is now true for goods the job itself made and sold.

## Replayed as asked
- **Made from a made product:** frame at 125.00 taken for a larger job; undo of the frame's finish is refused while it is out. Larger one undone, frame put back: 1/125.00, and the undo is then exact.
- **Two at once:** undo and take share the item locks. Take first: undo refused. Undo first: nothing left to take. Two undos: the second finds the first.
- **Last one sold before the undo:** refused. Sold and back: 1/125.00, then allowed.
- **Books and stock value:** the entry is the whole mirror and equals the minus on the item, so both move by the same cents, on the undo's day.
- No new right, ledger account or posting role.

## Can an EXISTING undo, outside this packet, write "0 units with a value"?
**The lane gave no answer:** nothing in the record, nothing in the commit messages.
**My answer: no, for a company with its stock in the books.** Found by reading:
- An arrival voided: refused when 0 units would keep a value, with added cost counted in, 0261_stock_cost_additions.sql:925-935 (`voidLeavesCost`, `voidValue`).
- Goods of an arrival sent back: the same, 0261:1069-1080 (`returnLeavesCost`, `returnValue`); before that, any stock document whose undo leaves such a pool is refused at the review and under the locks, document-stock-cost.ts:518-547, and again when the posting is decided, 0261:617-630. The same action is refused outright while an added cost stands, 0261:595-599.
- An added cost taken out: refused while goods that took a part are out, 0261:454-462, or when the books held less, 0261:472-477. It stands after the last movement, but there the goods are still in.
- Between two rows of one press: goods in and out carry units, so 0 units comes only on the last row, where the checks above speak. Only a value-only row can make such a moment, and only 0261 and this packet write those.
- Nothing is inserted into the middle: `stock_require_append` (0258_merged_stock.sql:862).
- Limits: the put-back of LEDGER-ENTRIES-2 is NOT on this base, so it is not covered. In a company WITHOUT stock in its books the void of an old goods receipt has no such check; the value page then says "Unstated" instead of a figure. That is older behaviour, not this packet.

## Not blocking
- The tie: two facts of one item in the same millisecond could sort the undo's minus before its plus. Needs the same date and time and a press one millisecond after the finish. Asking `>=` against the minus's own place instead of the goods' would close it.
- Still open from round 1: the Finish button has no stage; a cancelled or closed record can be finished.

## Join
- **Packet record, owed:** `docs/execution/packets/MAKE-STOCK-1.md` is still the design page (status "no code yet", number 0288, "parts put back are refused"). Write: 0272; the two shared changes; journals are exempt from the guard; parts put back are allowed; taxed bills refused; the answer above on other undos.
- **LEDGER-ENTRIES-2 with this packet:** check that its put-back never leaves 0 units with a value, and that it knows `split='gathered'` and `stock_finishes`.
- Readers: operation 201, own-line page 202. Migration 0272. Both will clash with other packets; the list in `line-host.test.ts` follows.
- `stock_check_document`, `inventory_valued_route`, `inventory_return_basis`, `stock_books_reconcile`, `inventory_document_cost_read` and `stock_book_document` are restated or wrapped: stack a sibling, do not take one side.
- New shard postgres-310 (`stock-finish-again`); the order in ci.yml moved. The kernel guarantee line is updated.
- The full CI run on the pull request is the first proof by running; the seven new controls must be seen red there.

## Not verified
Nothing was executed. The clicked journey, the red runs and the timings are as the lane states them.
