Verdict: ACCEPT
67b935ffff4c552810caaefce0266bb949df52b8

CODE REVIEW, the merge of BATCH-264 (4203ad9ce) into MAKE-STOCK-1. Read: ed40910ee and the hand-made parts of 67b935fff. By reading only; nothing was run.

## ed40910ee
- Undo's place: a new name and comment, the same behaviour. Right.
- Link added later: the probe now runs only when a stored link is seen; without one the statement runs as before this packet. The look sees the rows of the tenant in scope only, as the old check did: no weaker than the base, not blocking.

## The merge
- No file under packages or apps was merged by hand. The packet's own added lines in the five shared source files are all there. The migration moved from 0272 to 0276 without a changed byte.
- 0272 to 0275 of BATCH-264 restate none of this packet's functions, and it restates none of theirs. Nothing had to be stacked.
- **Lock plan:** a finish or its undo writes one entry and makes no plan, so the old guard holds: one entry, alone. Its order (record, items, books row) is the plan's order. The figure is worked out again under those locks.
- **Two entries in one press:** `stock.finished` and `stock.finishUndone` are in neither closed list (`ledger_entry_planned`, `ledger_mirror_planned`). A press that finishes AND posts something else is refused whole (`ledger.oneEntryPerTransaction`), never half booked. Safe; a limit to write in the record.
- **Both entries taken back in one press, on a made unit** (new test `mirror-undo-made`), by hand: 9,400.00 in, lost 0/0.00, back 1/9,400.00. Late cost of 10.00 before it went: 9,410.00, 0/0.00, back 9,410.00; undo of the finish refused until that cost is out. Late cost while it was gone: stays in cost of sales, unit back at 9,400.00. Each step walks the book row by row and compares books and stock; the page is read after each put-back. So the put-back of LEDGER-ENTRIES-2 cannot write 0 units with a value: a return brings units and cents in one row.
- **Billed charge:** touches customer invoices only. A finish reads supplier bills from the ledger; no shared row or function.
- **Raised once (0274):** the once-rule is asked only of buttons declared `once`; a finish in turns is not one.
- **Controls:** all 6378 texts in the repository's control files occur exactly once at this head. 24 point at 0276: 20 own, 4 older ones that moved along. 1889 = 1869 + 20; tables 333 = 331 + 2. Readers 201 and 202 are shared with nobody.

## Join on packet/BATCH-267
- That branch stands at f58df3e15 and holds migrations up to **0283**, not 0279. The next free number is **0284** (it takes the control files, `finished-goods.test.ts` and the comments with it).
- 0276 to 0283 there restate none of this packet's functions: no stacking needed. Look again if BATCH-266 joins too (its own 0276 to 0278).
- Trial merge: ten conflicts, all in lists and tests, none in source: ci.yml, package.json, run-matrix.sh, expected-red-live-target, tenant-completeness.manifest, reachability-producers, charges-together, universal-calculations (shard line only), learn-tour, line-host.
- Expected counts there: classified 1933 + 20 = 1953; tables 341 + 2 = 343. Readers 201 and 202 are free (203 and 207 are taken); `line-host.test.ts` lists them all. Re-pack the shards; make the schema picture anew, although it merges without a conflict.
- Kinds a signed-in person may send for review: the list is empty by default, so finished goods stay closed there. Right; opening it is the owner's.
- **The packet record is still the design page** ("no code yet", 0288). Owed before the join: the migration, the two shared changes, journals exempt, parts back allowed, taxed bills refused, the answer on other undos, and the limit "a finish stands alone in its press".
- The pull request's full CI is the first proof by running; the seven new controls and `mirror-undo-made` must be seen there.

## Round 2, at 2fc0354db (ACCEPT)
Only the packet's own changes since cbf01e1bd3 (round 1: REVISE). By reading and by hand; nothing was run, and no CI run was found for this branch. `M` = db/migrations/0272_stock_finish.sql.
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
- Limits: the put-back of LEDGER-ENTRIES-2 was not on that base; it is covered by the merge above. In a company WITHOUT stock in its books the void of an old goods receipt has no such check; the value page then says "Unstated" instead of a figure. That is older behaviour, not this packet.

## Not blocking
- The tie in one millisecond, which I named here: my mistake. The comparison was already against the minus's own place (M: the variable held the time less one millisecond), so such a fact was refused. ed40910ee only names it better.
- Still open from round 1: the Finish button has no stage; a cancelled or closed record can be finished.

## Not verified
Nothing was executed. The clicked journey, the red runs and the timings are as the lane states them.
