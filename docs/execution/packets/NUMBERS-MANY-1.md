# NUMBERS-MANY-1 — several units with their own numbers, or several lots, come into stock in one press

Status: BUILDING
CI tier: pending full
Branch `packet/NUMBERS-MANY-1` from `packet/BATCH-277` 13bc904ac4. Critical: money, stock, `db/migrations`. Trades: a workshop that makes 40 brackets with numbers, a tool or pump repair shop that puts rebuilt units back on the shelf, any shop that receives or counts numbered goods. No question to the owner: no new account, ledger role, right or tax rule.

## What exists and is reused
- `apps/web/src/stock-numbers.ts` (LOT-SERIAL-2) reads a pasted list, "L-17 = 12" for a lot, a number twice, and a sum that is not the quantity. Built-in Receive already takes up to 100 numbers on a line and works them through one by one.
- The kernel (LOT-SERIAL-1) refuses a number that is on hand already, under the item's lock. A lot's date stays with the lot (LOT-EXPIRY-1).
- A finish and its undo (MAKE-STOCK-1, last texts 0288, 0299, 0330, 0348), the piece that becomes a record (MADE-UNIT-1).
- Goods a customer brings back name the lines they were taken on, each with its own number: several already go in one press, and a line taken off stays out. Nothing is typed there.
- FINISHED goods, SERIAL-AND-LOT and WHICH-ONES-1 have no records on this base; the packets above are what they became.

## What is new
1. **One part for typing numbers**, used by every line that brings numbered goods in: a pasted list, or a first number and how many ("F-001", 5 gives F-001 to F-005). It answers the list, or what is wrong: twice in the list, more or fewer than the quantity, over 200. A first number without digits at its end is refused, never guessed.
2. **On the lines of a company's own document** (finish, receipt): "Several numbers" beside the number of a line makes one line for each number, in the form, before anything is saved.
3. **Before the yes** the review names a number that is on hand already, or is there twice.
4. **A finish takes several lines** of the one item its record makes, all or none, at most 200. The page shows each line's cost.
5. **The undo takes one, some or all of them**, each whole.

## The cost, and why one entry for each line
The part these goods take is worked out once for all of them, as today, and shared by quantity to the cent; cents left over go to the first ones in the order of their numbers. 484.50 over 5 is 96.90 each; 100.00 over 3 is 33.34, 33.33, 33.33. Each account gives exactly its part, so the record ends at 0.00.
**One entry for each line**, as five single presses write today: the undo of one unit is then the exact mirror of an entry that exists, and every reader (cost added later, merge, the check of the books) keeps asking about one movement and one cost. One entry for five would need a partial mirror nobody has.

## Doors and functions that change
- Migration `0353_numbers_many`: `stock_finishes` may hold several rows of one transaction. New `stock_finish_split`. Restated from their last texts: `inventory_gathered_movements`, `stock_book_document`, `stock_finish_review`, `stock_finish_undo_plan`, `stock_finish_book`, `stock_finish_unbook`. `stock_finish_plan` is not touched.
- `document-stock-finish.ts`, `document-stock-cost-inputs.ts`, `document-stock-executor.ts` (review rows, numbers on hand), `stock-finish.ts` (words), `opened-records.ts` and the gateway (one record for each piece), `stock-numbers.ts`, `document-editor.ts`, `surface-composition.ts` (Receive).
- Locks as today: the record, the item, the stock period, the books row; then everything is worked out again.
- Closed in the real sign-in as finished goods are (`finishedGoods` waits for its own review); company B has none of it without that part.
