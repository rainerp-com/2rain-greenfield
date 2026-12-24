Verdict: REVISE
cbf01e1bd3020d63a27dfb9875852748fed57f26

CODE REVIEW, round 1. By reading only, against packet/BATCH-263 044fefa81; nothing was run. `M` = db/migrations/0272_stock_finish.sql.
The figure, the share, the one entry, the two rights, the locks and the closed list are built as ruled. The undo is not safe: two blocking defects, both in it.

## Blocking
**1. Undoing the finish of the only unit locks that item for good.** M `stock_finish_unbook` (insert of the undo's shares, place from `stock_cost_place`).
- The goods-out movement is already stored when the undo's minus is written, and `stock_cost_place` puts that minus AFTER the last movement, so after the goods-out. The item's book then reads: in 1 / 0.00; cost +125.00; out 1 / 0.00; cost -125.00. After line 3 it holds 0 units and 125.00.
- Both readers of that book refuse such a moment, for ever after: `stock_ship_relief` (0261:706, `running_q<>0 OR running_minor=0`) and `replayInventoryValue` (inventory-valuation.ts, `pool.quantity.n !== 0n || pool.value.n === 0n`; `complete` never comes back).
- Scenario, the commonest one (one job, one piece): parts 80.00 and a bill of 45.00, finish 1, undo, finish again at 125.00. The pool says 1 / 125.00. Then taking or selling that frame is refused (`stockAccounting.costHoldRefused`, whose words ask for a unit cost on a receipt), a second undo is refused ("cannot restore a valid cost pool"), it cannot be merged, and Inventory value shows "Unstated". Movements and shares are append-only, so nothing a person can do repairs it. The next frames of that item are locked in too.
- Why the tests are green: `held()` sums and `reconciled()` compares totals; neither walks the book. No test takes stock of an item after an undo that emptied it (`stock-finish-refused` finishes FRAME again and stops; its Job 5 undoes OTHER with one still on the shelf).
- Fix: the undo's minus must stand between the finish and the goods-out (place taken without the undo's own transaction), as the review already assumes when it leaves the addition out of the history.
- Test: finish the only one, undo, finish again, read Inventory value, take it for another job at 125.00, put it back, undo again. Also with a purchased unit arriving in between. One control on the place.

**2. A later cost put on the finished goods stays behind on somebody else's goods when the finish is undone.** M `stock_finish_undo_plan`: no check for a standing "Add cost to stock" on the finished line. `stock_cost_movement_guard` (0261) refuses only the same action, and `stockCost.returnLeavesCost` only speaks when nothing is left.
- Numbers: frame B on the shelf at 100.00. Frame A finished at 125.00. A late bill of 10.00 is put on A with "Add cost to stock" (what this packet's own page advises). Pool 2 / 235.00. Undo A: pool 1 / 110.00. B is now worth 110.00, and A finished again comes in at 125.00, not 135.00. The person read "The exact mirror of the finish".
- With B absent the same undo is refused, so the outcome depends on what else lies on the shelf.
- For goods back to a supplier 0261 chose this on purpose; a finish that is undone is not that case.
- Fix: refuse in words while an added cost stands on that line ("take that cost out of stock on its bill first"), then the undo is exact. Test both, with and without another unit.

## Smaller, but silent: same round, please
**3. The list of "what it makes" follows today's link only.** M `stock_finish_plan` and `stock_finish_standing`: `kinds` comes from the record's link as it is now; the guard uses the items that were really finished. Five to make, 400.00 of parts, two FRAMES finished (160.00) and sold on the same job; the job is reopened and "Makes" corrected to GATE. The sold frames now count as parts: the job "holds" 400.00 instead of 240.00, and one gate goes in at 133.33 instead of 80.00. The guard only stops the next one, in words about something else. Take the items of the record's finishes along in `kinds`, or refuse another item while a finish stands.

**4. Amounts of journals to a person who may not read the journal.** `stock_finish_other` gives entry number and amount of every journal that names the record. It is gated by the item cost right, not by `ledger_may_read`, unlike `ledger_record_pl` beside it. A wages journal of 60.00 on the job is read in the Finish confirmation, and stands in the record the assistant is given (`finishedGoods.other`); the page itself hides it, because it draws nothing without the profit and loss part. Without the journal right: say that something is not counted, without number and amount.

## Not blocking
- Design read 4 asked for a guard "whatever its kind". A journal that takes cost off the record is exempt ("an entry that counts nothing here took nothing"). The totals stay right and the page names it, so I accept it, but the record must say so.
- "Not counted, because it is no part taken and no supplier bill" is untrue for a finished unit sold on the job, and for a repair shop that takes the worn pump from stock and makes the same item: its 200.00 stays in cost of sales. The rule is as ruled; the sentence should name the case.
- The Finish button has no stage: a cancelled or closed record can still be finished.
- A finish whose part rounds to 0.00 skips the "stock left since" question at its undo. No money moves.
- `module-runtime-interpreter.ts`: every Raise with lines now reads linked records for line rules as the person; `module_links_unmatched` changes how a later link goes live for every app. Both look right (own reads, cleared when the policy moved; a true/false answer only, not for the runtime roles), but they are shared changes: name them in the record.
- The kernel guarantee line "refused once stock that took a part left or such goods are out" should also name points 1 and 2 when cured.
- The record is still the design page: number 0288, "parts put back are refused", no word on the four 0261 readers changed.

## Worked by hand, right
- 10.00 for three, one at a time: 3.33, 3.34, 3.33. Two of five from 400.00: 160.00, then 240.00. Two accounts 80.00 + 50.00 for three: 43.34, 43.34, 43.32. Each account ends at 0.00; the entry is the sum of the accounts.
- Two frames at 200.00 and one finished at 125.00: 3 / 325.00, average 108.33.
- Parts back after the last finish: the job shows -80.00, named; raised by one with new parts of 80.00, it holds 0.00 and refuses, correct. Undo of the first of two finishes: cost and count come back.
- Zero cost: refused in words. Twice, two people, a bill in between: the plan is worked out again under the books row and must equal the confirmed digest.
- Goods sold, taken, or counted down since: refused. Moved to another place: refused. Sold and back: allowed.
- Closed month: finish and undo refused, nothing waits. Day: not before the newest cost it takes.
- Rights: both, in that company, plus the item cost right; asked before any figure is worked out, so the refusal tells no amount. No new right, account or role. Own hours: said, not posted.
- Serial and lot: one line, one number, by the existing checks.
- The seven restated functions, compared word by word with their last bodies: only the additions the header names.
- Two new tables: tenant, environment and company in every key, row security forced, nothing granted.

## Controls
All 17 texts occur exactly once at the head and each names its kill; the four older ones that were moved keep their mutation. Missing: the digest the yes binds (`stockFinish.reviewChanged`), and the day before a cost.

## Join
Migration 0272 and the readers 201 (operation and surface) will clash with the other packets; `stock_check_document`, `inventory_valued_route`, `inventory_return_basis`, `stock_books_reconcile` and `inventory_document_cost_read` are restated or wrapped: a sibling that restates one must be stacked, not taken. CLASSIFIED 1829, table count 332, shards 302 to 309.

## Not verified
Nothing was run: point 1 follows from the order of the rows and the two conditions quoted. Whether a merge of the made item re-points the record's link (then point 3 applies there too). The clicked journey and the red runs. How a taxed supplier bill splits its tax over the line that names the record: 0261 refuses such bills, Finish takes the line as it is booked; please say in the record what happens, it is an owner's subject.
