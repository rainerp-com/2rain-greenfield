# COUNT-SPEED-1: posting a long stock document holds its parts for seconds, not half a minute

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/COUNT-SPEED-1` from `packet/BATCH-290` b14c63d0cb. Critical: stock, money.
**Grants: none. No new right, login, page, action, setting or refusal.** Two inner tables get a column (`moved`); two inner functions are new and nobody may call them: `stock_moved_columns` reads the names of the movement's columns from a release, `stock_moved_kept` writes them beside a posting when its row is made.
**RULE ZERO.** Nothing a person sees. Which blocks make this: none, it is the general posting (`#post`) and the general stock functions, for every type that moves stock, also a company's own; no type is named. The tests in the books run on a company's own records.

## What took the time
1. Fourteen statements for each line, about 1 ms each. Two of them read a whole table for each line, so they grew with the company.
2. In the books: the check of each movement unpacked the whole design of the release (1 MB) up to three times for four column names, and the finishing functions copied the whole document once a line.

## The cure
- **Program.** One statement for all lines for each question and each write (`posting-rows.ts`, `reserved-stock.ts`): counts, adjustments, transfers, receipts, shipments, documents. Every check stays in the program, in its old order, with its old words but for one: lines of the companion document that were not all written were named by a line's id, now by the document's (not reachable in ordinary use). Movements and the rows of a shipment's projections are counted as they are written. "What is free" has one answer, `freeAtAll`.
- **Migration `0420_count_speed.sql`** (provisional; the loader refuses a gap, so not 0435). The database writes the column names once a posting, over whatever the row says, and refuses where one is missing. The check stays one per movement, at commit. `stock_finish_difference`, `_legacy` and `_company_move` take the lines out once: each movement one line, each line one movement, none left over.
- **Left out by the design read's ruling:** the two row triggers of the movement table (ruling C).

## Measured on the final code
From the first stock key to the end of the commit, old beside new at the same time on one machine, one run each; one line in twenty has a difference. This machine is about 1.5 times slower than that of the first builder, who had 19.1 to 4.2 s (outside the books) and 44.0 to 5.0 s (in them) for 2,000 lines.
| | 300 lines | 1,000 | 2,000 |
|---|---|---|---|
| Count, outside the books | 4.9 to 1.3 s | 17.4 to 3.1 s | 32.9 to **6.1 s** |
| Count, in the books | 6.8 to 1.4 s | 26.4 to 3.2 s | 48.8 to **6.6 s** |
| Receipt of one item, in the books | 8.9 to 2.0 s | 30.6 to 5.5 s | 64.8 to **14.0 s** |

One line is not slower: outside the books 0.1 s before and after; in the books 0.2 s, and 0.5 s both ways for an item with 3,300 arrivals.
**The aim of 3 seconds for 2,000 lines is not reached**: 4 to 7 s, by the machine. A count grows no faster than its lines; a long receipt still does (see Open).

## Proof
- **Old beside new.** The same test files on b14c63d0cb and on this branch with the same ids drawn; every table of every database compared (times and the trail's own ids left out; the tool sees one changed cent). 29 files: company moves (3), merges (2), holds (2), lots and serials (3), slips and part returns (3), returns to suppliers (2), costs (4), counts (3), waiting stock (2), `inventory-posting` (13 databases), `inventory-documents`, `transfer-in-books`, `booked-stock`, `unit-stock-custody`. **No difference in any quantity, cent, layer or journal**, but for two tests that send two rivals at one moment and accept either as the winner (`stock-tracking`, `supplier-return-books`). In one file two lines of a document changed places in the list of what was created: that list was never in a fixed order.
- **The way of that comparison was not kept:** the first builder's tool, which fixed the ids and nearly the clock, is not in the repository, and nothing here says how it did so. What is known: the same file run in both trees, the ids drawn alike, then every table read and compared row by row, without times and the trail's ids. It is not repeatable from this branch alone. A way to do it again, not tried: load a module first (`node --import`) that draws `randomUUID` from a counter, let the database draw its ids the same way, keep both databases, and compare every table as sorted `to_jsonb(row)`.
- **Green on this branch:** those 29 files, 51 more PostgreSQL files that post stock, types, lint, `regen-shared --check`, and the architecture files with the unit and integration files that name these sources.
- **Tests of its own.** `count-speed` (as many statements for twelve lines as for three; one item twice; the second line refused, nothing written; two documents in opposite order; Post twice; in the books the columns, a line left over, a line moved twice, one item twice going out with cents that do not divide, a release without a movement table, nobody states them, no login writes them), a goods receipt in `stock-books-receive` and a move between two companies in `company-moves`, both with a line left over and a line moved twice.
- **Controls:** 33 run red for their own reason and restored: eight new (`COUNT-SPEED-1.expected-red.json`), 25 older that followed their lines. "None twice" is tried with the triggers asleep and the two keys of a movement's source off, inside a posting that is taken back. Without it a receipt and a move would be posted; a count or an adjustment is still refused by the digest of what was read.
- **Last sitting (after the read, with main 412a72fd2 merged):** green are the types, `count-speed`, `stock-books-receive`, `company-moves`, `fulfillment` and `inventory-posting` whole, and the architecture files that name these sources. The six controls of the closing question ran red and were restored; the other 27 are of the sitting before.

## Changed in tests, and why it is no weaker
- The three lists of who writes a record's table now count a call of `writeRows`; without that the shared statement would have hidden its callers. A planted caller was seen by all three.
- `inventory-posting`, the transfer that breaks half way: both sides are one statement now, so its probe counts a side BEFORE the row and not AFTER. It still asks for exactly one side, then the refusal, then nothing written.
- `count-speed` left the frozen design of the old orders, whose list may only shrink.

## Point 2
An arrival made afterwards from a bill asks the question already: `copy-day.ts`, tested on made-up types in `bill-first-chain`, control `b290-counted-since`. Nothing built.

## Open
- `ledger_entry_balanced` adds up the entry once for each of its lines, so a long receipt grows faster than its lines; `inventory_cost_matches` reads a slip's whole cost plan for each movement (400 lines: 7.8 to 6.3 s, first builder).
- Red or not run here, in tests of the test machinery that this change does not touch: four ask a real Docker (`docker ps`: three in `dependency-boundaries`, one in `repository-hygiene`); in `test-lock-observability` one is red on the old code as well, and the last five were cut off by the time limit. GitHub answers for them.
- **At the join with BATCH-291:** `heldOffFree` goes into `freeAtAll` once; its check in `enforceNegativeStock` reads `reserved.byNumber`, which is kept untouched beside `heldByNumber`; 0420 is written again on the last text of `stock_movement_complete` and the finishing functions.

## Test it yourself
In a company with its stock in the books, make a stock count of a few hundred items, change one figure, press Review, then Post. It is posted in a second or two; the journal shows only the item that differed. While it posts, a sale of one of these items waits that long and no longer.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COUNT-SPEED-1","base":"412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8","head":"7b5fa406f33891ff0767a8f48b6549533125ef4c","changedPaths":[".github/workflows/ci.yml","db/migrations/0420_count_speed.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","packages/postgres-provider/src/fulfillment-lifecycle.ts","packages/postgres-provider/src/goods-receipt.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/line-stock-hold.ts","packages/postgres-provider/src/posting-rows.ts","packages/postgres-provider/src/reserved-stock.ts","packages/postgres-provider/src/waiting-stock.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/record-creation-writers.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/record-table-writes.test.ts","test/architecture/x30-line-writer-header-lock.test.ts","test/evidence/BOOKED-STOCK-1.expected-red.json","test/evidence/COUNT-BOOKS-1.expected-red.json","test/evidence/COUNT-SPEED-1.expected-red.json","test/evidence/HOLDS-HOME-1.expected-red.json","test/evidence/INTERCO-STOCK-1.expected-red.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/LOT-SERIAL-1.expected-red.json","test/evidence/RECEIPT.expected-red.json","test/evidence/SALE-FULFILLMENT.expected-red.json","test/evidence/STOCK-COUNTS-2.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/evidence/posting-kernel-admission.expected-red.json","test/evidence/pur-2a.expected-red.json","test/helpers/posting-statements.ts","test/postgres/company-moves.test.ts","test/postgres/count-speed.test.ts","test/postgres/inventory-posting.test.ts","test/postgres/new-beside-task-clicks.test.ts","test/postgres/stock-books-receive.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/posting-rows.ts","name":"writeRows"},{"path":"packages/postgres-provider/src/posting-rows.ts","name":"askedRows"},{"path":"packages/postgres-provider/src/reserved-stock.ts","name":"lockReservedStocks"},{"path":"packages/postgres-provider/src/reserved-stock.ts","name":"shippedBy"},{"path":"packages/postgres-provider/src/line-stock-hold.ts","name":"freeAtAll"},{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receivedLedgers"},{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receiptRows"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"insertMovements"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"writeProjectionRows"},{"path":"test/helpers/posting-statements.ts","name":"oneLineMore"},{"path":"test/helpers/posting-statements.ts","name":"oneLineTwice"}]}
```
