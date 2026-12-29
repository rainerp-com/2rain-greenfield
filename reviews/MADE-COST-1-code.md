Verdict: REVISE
2b49a8710c50ffe805f3f76c2ec506d44bffef33

Read with git only (show, diff, grep). No test was run by me. "0402" is `db/migrations/0402_made_cost.sql`.

The arithmetic, the locks, the rights and T1 to T7 are right. Three faults remain: one wrong amount nobody is told of, and two dead ends. Each has a small cure, and none needs a new function, right or name. The next read can be of the cures alone.

## Faults, by weight

**F1. An amount an hour in another currency counts as 0, and nobody is told.**
- Case: a job in CAD, parts 653.00, 12 hours. The company chose "Overhead 15.00 an hour" in USD, by a slip or on purpose. The 180.00 is left out. The cart goes into stock 180.00 too low, and no sentence says so.
- Place: `cost_now` (0402:440) counts the line only where its `currency` equals the record's. `cost_told` (0402:627) prints lines that came to something, and names as left out only lines the company does not use. This line is used and came to 0, so it is in neither list. `cost_ways_apply` takes any currency.
- The neighbours do it right: hours in another currency are named, and an amount of the record in another currency is refused.
- Cure: do as for an amount of the record. When there are hours for the line and its currency is another one, refuse with `stockFinish.currencies`. Test: 15.00 USD on a CAD job.

**F2. What waits cannot go back once a cost in a second currency names the record.**
- Case: 500.00 CAD waits on "Being built". A service bill of 80.00 USD for the same job is issued. Now put, take back and finish are all refused with "more than one currency", and archiving is refused because cost still waits. The 500.00 stays an asset until the USD bill is voided, although that bill is right.
- The accepted design says "What waits may always go back".
- Place: `cost_wait_plan` calls `cost_now` before it looks at `act`; `cost_now` raises `stockFinish.currencies`. The same for a money field below zero (`stockFinish.belowZero`).
- Cure: for `back`, take the amounts, currency and scale from `cost_waiting` alone, and tell the other figures only when they can be worked out. That a finish refuses two currencies is older and may stay. Test: the case above; 500.00 goes back.

**F3. Own equipment can never change its place.**
- Case: grinder U-7 (450.00) became own equipment at yard Main and is moved to yard North. Changing "Kept at" on its record is refused, where the company lets that link change.
- Place: `unit_place_rests` (`0346_move_in_books.sql:207`), not stated again here. It compares pieces with units. The new `unit_place_counts` (0402:1804) leaves own equipment out, so Main has 0 pieces and 0 units: "its stock still stands here". If that is passed, North has 0 pieces for 1 unit: "its stock is not there". There is no piece to move, so no transfer helps. The only way round is back into stock, transfer, and a new asset with a new life.
- An item not followed by number is refused too: 3 pieces for 3 other units is 3 >= 3.
- Cure, two parts that belong together:
  1. `unit_place_rests` returns NULL after its questions about out and booked when `own_equipment_stands(u.entity, of_unit)`.
  2. `own_equipment_plan` chooses `mirror` (0402:1413 to 1417) only while the unit is still kept at `was.place_id`; else `back` at its place now. Without this the mirror would put the piece at Main while the unit is at North.
- Test: change the place while it is own equipment, go back the same day; pieces and units agree at both yards, 450.00 in stock.

## Take along

1. **A merged item.** The item of a piece is merged into another while the piece is own equipment. Back into stock uses `was.item_id`, and the kernel refuses with `INVENTORY_ITEM_MERGED` or `INVENTORY_ITEM_INACTIVE`. `refusal()` in `own-equipment-step.ts` has no words for these, so the person sees a fault. Cure: use the item it was merged into, as `back`, and give the remaining kernel refusals a sentence (an archived place too).
2. **Two corrections that cancel.** Lines move by -50.00 and +50.00 on the same accounts and marks. The finish says "press put"; put says there is nothing new. The way out is to take all back and put again. Say that, or keep the two rows without an entry.
3. **Taking back a part** takes it from the last account by code, not from the wrong bill. The next put corrects it. One word in the review is enough.
4. **After an exact mirror** the unit's record can never be merged: `merge.fixedAsset` asks only whether the asset was disposed. Older text, but the mirror makes it common. Cure: leave withdrawn assets out.
5. **Costs dated later** in another currency are shown with the record's number of decimals (`costTold`).
6. **A chosen line that has left the design** still fills the form and is then refused as "line", without its name.
7. **"Hours"** is a fixed word (`HOURS_LABEL`, `declare-cost-lines.ts:20`). Every other line, button and label can be named by the company.
8. **Tests that are missing:**
   - Two sessions at once: none in the new files, for waiting, finishing or own equipment. Add one each: bill against put, finish against put, two people pressing "Becomes own equipment".
   - `own_equipment_apply('finish')` without `begin`, and with another move. The code refuses both; no test shows it.
   - Own equipment for a unit that is booked, lost or of another company.
   - A control for T2, T3 (`stock_units_gone`), T5 and T6.
9. **Controls.** Eight of the twelve were run by hand, before a test was renamed and a message changed. 66 of the 69 older ones were not run. The record says so honestly. Run the twelve with the runner at the join.
10. **Papers.** Two migrations carry number 0402 (this one and `0402_when_paid.sql`). `MADE-COST-1-design.md` is not at this commit; the accepted text is at `3ccebbb163:docs/execution/packets/MADE-COST-1.md`. The design promised that the register's list tells an asset came from stock; the record says openly that it does not.

## The points asked

**1. T1 to T7 and the locks.** All seven are in the code.
- T1: a line gives at most what it came to less what goods took; more waiting is refused. T2: tested in both orders, and the void of a 653.00 that is in goods is refused. T4 has a control. T5: 450.00, back, and again at 420.00.
- **The dropped lock is right.** `cost_head` and own equipment take the company's books row FOR NO KEY UPDATE and work the figures out again after it. Everything that writes a journal entry takes the same row, so bills, voids, parts out and back, finishes and cost added to stock wait for each other.
- Hours clocked out or corrected take that row too, when they read the closed month.
- **Pay rates do not**, nor does a change of the record's own amount. That gives no wrong money: the press works from one view of the data, and a rate added in the same moment falls into the next difference. A press also locks the record against a change; a finish compares its digest. The record's sentence names only bills, voids, finishes and presses, and is true.

**2. Migration.**
- The six functions a login may run ask the person's rights again and the company of the record; the seventh answers yes or no to the program only. Without the right to see costs no amount is returned.
- All four tables have row security and no grant. `own_equipment_moves` has no policy, so it is shut, as in 0384.
- `own_equipment_apply`: step 3 needs this person's approval of the last 15 minutes and a row written in this very transaction, and compares move, transaction, moment, company, item, place and quantity.
- The `ledger_mark_copied` wrapper opens only for this packet's reasons, with a claim of this transaction.
- 22 functions stated again were compared by script with their last text: only the intended lines differ.

**3. Books.** Legs and sources are made from the same rows, so entries balance. A to E are tested to the cent. Reconcile compares every leg outside stock. Closed month, half a cent, 0.00 and corrected hours are right. Another currency is not: F1 and F2.

**4. Own equipment.** Out, held, sold, exchanged, wear posted between, twice there and back: right by reading. Two people at once: one waits and is then refused, by reading only. Moved: F3. Item merged: take along 1.

**5. Rule zero.** Kept. The five buttons are catalogue entries, the forms are the general ones, no type or field is named, and a company can place, name and remove them itself. One fixed word: take along 7.

**6. Write-off to any cost account.** Right. Same people as before, the company names the accounts, cost of goods is refused, papers with tax are still refused, and no older type changes meaning.

## Joining the three lanes

**CASH-BASIS-1.** What the record says is nearly enough. Add the names, because the reader there decides by reason and `stock.%` would catch all five as goods:
- `stock.costWaits`, `stock.costWaitsBack`: left out "when paid"; "costs moved into stock" when goods count when sold.
- `stock.finished` and `stock.finishUndone` that take from a waiting account: the same.
- `stock.ownUse`, `stock.ownUseMirror`, `stock.fromOwnUse`: equipment, outside the profit.
- The waiting account (Other current asset) must count as waiting in `whole`; today only three other kinds do.
- One of the two migrations gets another number. A to E go into its drawn test.

**TAX-IN-COST-1.** `stockFinish.taxed` stands in three places: `stock_finish_plan` (0402:677), `cost_wait_plan` (0402:944) and `stock_finish_plan_of_parts` (the older plan, text in `0348_bill_price.sql:811`, renamed here). All three change together. Unclaimed tax must be in the counted amount of `stock_finish_lines`, keep the branch for waiting cost, and be in the guard against voids.

**BILL-FIRST-1.** Bills made in one press must still pass `stock_finish_held_guard`. An earlier day must not fall before the last press (`beforePress`). A receipt dated back changes the average a piece left at when it became equipment.

**All three** must start from this packet's text of `stock_finish_lines`, `stock_finish_held_guard`, `stock_finish_plan`, `ledger_mark_copied` (a chain of renamed functions), `require_record_archivable` and `stock_books_reconcile` with its `_movements`.

## Not read

`rate-asks.test.ts`, most unit tests and the test helpers; the changes to 28 older controls; the schema snapshot; `ci.yml`; the entries of `step-catalog.ts` for "Take waiting cost back", "Becomes own equipment" and "Back into stock". No browser, no CI and no database was used.
