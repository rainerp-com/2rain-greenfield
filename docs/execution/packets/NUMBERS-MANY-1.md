# NUMBERS-MANY-1 — several units with their own numbers, or several lots, come into stock in one press

Status: BUILDING (gates running)
CI tier: pending full
Branch `packet/NUMBERS-MANY-1` from `packet/BATCH-277` 13bc904ac4. Critical: money, stock, `db/migrations`. Trades: a workshop that makes 40 brackets with numbers, a tool or pump repair shop that puts rebuilt units back on the shelf, any shop that receives or counts numbered goods. No question to the owner: no new account, ledger role, right or tax rule.

## What a person does
1. On a line they paste the numbers, or give a first number and how many: "F-001" and 5 are F-001 to F-005. They see the list before anything is saved or posted.
2. What is wrong is named before the yes: a number twice, one that is in stock already, more or fewer than the quantity, a first number that does not end in a digit (never guessed), more than 200.
3. One yes puts all of them into stock, or none. Five frames that cost 484.50 are 96.90 each; the work order ends at 0.00.
4. The undo takes out one, some or all of them, each with its own cents.

| Way in | Where the numbers are given |
|---|---|
| Finish of a made product, and any receipt document a company built with a number on its lines | "Several numbers" on the line, in the form; one line becomes a line for each number |
| Goods received (built in) | On the Receive page, beside the list that was there |
| Counted and found | "Several numbers" on the line of the count |
| Taken back from a customer | Nothing is typed: the lines name what went out, each with its number, and a line taken off stays out. As before |

## Reused
The reading of a list and the checks of LOT-SERIAL-2 (`stock-numbers.ts`), the kernel's own refusal under the item's lock (LOT-SERIAL-1), the finish and its undo (MAKE-STOCK-1), the record of a piece (MADE-UNIT-1). FINISHED goods, SERIAL-AND-LOT and WHICH-ONES-1 have no records on this base; these packets are what they became.

## The cost, and why one entry
The part these goods take is worked out once for all of them, by the unchanged plan, and shared by quantity. Cents left over go one by one to the first ones in the order of their numbers (G-9 before G-10): 100.00 over 3 is 33.34, 33.33, 33.33. Each account gives exactly its part.
**One entry for the press**, as today's single press writes one. The ledger admits one entry and one claim in a press, on purpose; that rule is not touched. (The first design said one entry for each line.) Below the entry every line keeps a cost of its own, as the lines of one bill do since BILL-PRICE-1. All lines undone together: the entry's exact mirror. A part of them: an entry over exactly their cents, account by account.

## What changed
- Migration `0353_numbers_many`: `stock_finishes` may hold several rows of one transaction, `stock_cost_additions` names the line (`goods_id`). New `stock_finish_parts`. Restated from their last texts: `inventory_gathered_movements`, `stock_book_document`, `stock_finish_unbook`, `stock_books_reconcile` (0288), `stock_finish_undo_plan` (0299), `stock_finish_review`, `stock_finish_book` (0330), `stock_finish_lines` (0348). `stock_finish_plan` is not touched. Every right is as it was.
- Locks as before: the record, the item, the stock period, the books row; then all is worked out again.
- A finish that opens a record makes one for each piece; the undo archives those of the pieces it takes out, and no other. A finish of one line keeps the record IDs it had.
- A document that takes goods back copies up to 200 lines (other buttons: 100, as before). A form post may be 256 KB (was 64): 200 saved lines are about 80.
- Receive takes 200 numbers and lines in one press (was 100).

## Real sign-in
Finished goods stay closed as they are (`receiveStock`, `sendStockBack` in `staff_member_closed_part`); no kind of change is new, so there is no new row. The two boxes on Receive and on a count are on pages that are open already: a company that follows numbers sees them at once, one that does not sees nothing. If the orchestrator wants those closed too, it needs a switch nobody has today.

## Beside ROLE-LINE-1
It changes who may save a line of goods (`module-runtime-interpreter.ts`, the checks of a line); here that file only gets another limit for copied lines. The several lines are saved by the ordinary line action, so its cure holds for them too. Not merged.

## Controls (`test/evidence/NUMBERS-MANY-1.expected-red.json`)
`nm-cents-left-over`, `nm-entry-counts-once`, `nm-part-is-no-whole`, `nm-one-item`, `nm-undo-own-pieces`, `nm-back-lines-cut`.
Older ones that follow their text to 0353 or its new wording, none weakened: BILL-PRICE-1 (3), MAKE-STOCK-1 (9), PROOF-2 `proof2-finish-undone-while-out`, SHOP-RESULT-2 `goods-finished-once`, DELIVER-UNIT-1 `du-due-keys-in-step-order`, MADE-UNIT-1 `mu-kind-gone-unsaid`, X5-DOCGEN-1 `docgen1-line-cap-cut`.

## Gates
@@GATES@@

## Found on the way
The undo button's reader stopped at 101 lines. With the higher limit it would have taken 101 of 200 out of stock without a word; the test of 200 caught it, and `nm-back-lines-cut` keeps it.

## Limits, filed
- Goods made are finished in the item's own stock unit, as before. A lot gets its date on Receive or on the lot's page; a finish asks for none.
- The lines of a document are saved one after the other; if the connection breaks, the form says so and goes on. Stock moves only with the one yes.
- Receive for a single order line ("Choose one number here") takes one; the page for all lines takes several.
- A part of a finish cannot be undone once an account it used was closed, or its record was archived; undoing all of it still can.

## Test it yourself
1. A job that makes 5 of an item followed by unit; take its parts. Press Finish, open the finished goods, Edit.
2. On the line: quantity 5, "Several numbers", first number F-001, how many 5, "List the numbers". Try 4 first. Save.
3. Mark ready, Put into stock: read what each takes, say yes once. The job says 5 of 5.
4. Take out of stock again: take four lines off its document and undo one. Then the others.
5. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/numbers-many-finish.test.ts` (about 3 minutes)
