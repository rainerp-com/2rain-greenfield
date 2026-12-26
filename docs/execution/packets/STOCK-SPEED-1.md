# STOCK-SPEED-1 — every stock step fast: why it was slow, repaired at the cause

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/STOCK-SPEED-1` from `2d55460ef` (batch 274), `packet/BATCH-272` merged first, now at `9a9f48aad`. Migration 0331 (0327 in the lane), shards 595 to 597 (provisional). No reader rung, no grant, no new right. Code review: ACCEPT at `6974a2b84`, no blocking point; after it only a shard tag and this record. Joined in BATCH-275 at `c7ae8942d`; there 0331 states `ledger_mark_copied` with what SHOP-RESULT-2 (0330) added, and three controls of SHOP-RESULT-2 name 0331.

## What was found (measured before any change)
Sandbox, the project's own PostgreSQL image; five presses each of the direct delivery of `batch-272-direct`. Small: that design (57 record types, 1,266 rights in the store). Large: the same steps on the hire proof company (`RULE_STEPS`, 66 record types, 1,565 rights). Nested statements by `pg_stat_statements`, functions by `track_functions`, plans by nested `auto_explain`.

| Statement | Small | Large | of which rights | of which reading the design |
|---|---|---|---|---|
| read of the stock book | 310 ms | 452 ms | 267 / 419 ms | 24 / 27 ms |
| `stock_check_document` | 295 ms | 448 ms | 268 / 420 ms | 24 / 27 ms |
| `inventory_finish_document` | 283 ms | 418 ms | in 3 of 4 calls 251 / 390 ms | 24 ms, twice |
| the read over `inventory_return_basis` | 315 ms | 394 ms | 267 / 360 ms | 25 / 27 ms |

1. **A guard that worked once for each right in the store.** `stock_read_held` (0301) called `staff_record_mark` again for every right, though it hangs only on the question: 3,027,688 calls in 20 presses (large 4,459,024), 20.6 ms a question, 12 to 15 questions an action. BATCH-272 repaired it in 0311 while this lane measured; that text stands. Mine, by key, would save about 60 ms a press more: not restated, as told.
2. **The design was unpacked twice for each reading:** `inventory_stock_plan` turned 1.06 MB of text into JSON once to see which piece it is and once to answer, 24 ms, 34 times a press.
3. **Plans that are bad because a table is new.** Until PostgreSQL has counted the tables it takes them for empty and joins everything with everything, so the time GREW with each delivery. `stock_ship_relief` (0311): 1,151 ms for ten lines after 160 movements, 1 ms once counted. The same in `ledger_mark_copied` (0326; 117 ms) and in the program's read of the lines an arrival is for (2 ms, then 62). This is why two installs differed, and most likely how a slow machine reached 15 s.
4. **The stock book put the frozen cost of every movement the company ever made together twice,** in functions called for each row: 0.3 ms a movement, four times a press.
5. **A guard that runs for each movement** (`stock_movement_complete`) unpacked the design twice each time.
6. Not a cause: the time limit, the locks. One index was missing: a document's yes by its transaction.

## What was built (0331, and one statement in `line-stock-hold.ts`)
| | Change |
|---|---|
| `inventory_stock_plan` | unpacked once |
| `inventory_stock_operations` (new, nobody may call it) | only the stock actions, a fiftieth of the design; read by `inventory_press_route`, `inventory_valued_route`, `inventory_return_basis` |
| `stock_ship_relief`, `ledger_mark_copied`, the arrival's lines in the program | each row finds the next by its key, in a fixed order, counted tables or not |
| `inventory_book_history_movements` | each movement's cost is put together once, in the statement |
| `stock_movement_complete` | the same three excuses, the document's own evidence first |
| index `inventory_document_grants_transaction` | (company, transaction) |

No copy is kept, no limit moved, no check removed. The lines that lock, and those that refuse, are the old ones in the old order.

## Before and after, ms, five presses, each on a fresh company
| Press | Small before | Small after | Large before | Large after |
|---|---|---|---|---|
| receive, preview | 4460 4016 4234 3818 4534 | 2051 1878 1722 1735 1759 | 8125 9247 5302 4475 4317 | 2212 2018 1820 1939 1709 |
| receive, yes | 3943 3946 4308 4580 4152 | 1961 1587 1563 1739 1600 | 8202 7362 4546 4072 4185 | 1992 1836 1854 1814 1643 |
| take back, preview | 7550 6835 6574 6779 6890 | 2166 2336 2220 2450 2360 | 8679 7938 7910 7762 8021 | 2190 2575 2520 2431 2407 |
| take back, yes | 6654 6405 6415 6578 7015 | 2062 2357 2226 2491 2276 | 8232 8220 8105 7263 8788 | 2503 2294 2597 2282 2511 |

The machine was about a quarter slower at the "after" runs (a bare `SELECT current_user` too), so the gain is a little larger. The slowest single statement of these presses: 648 and 1,216 ms before, 154 and 136 ms after. No press was free of a statement over 100 ms before; 30 of 40 are now, the others have one.

Ten lines in one delivery, small company: preview 5,078 ms with the old text, 2,984 after; the finish of the slip 1,349 ms, then 87. After 250 more movements the times are the same: they no longer grow.

**The aim, honestly.** The preview of Receive is under 2 s (small 1.7 to 2.1, large 1.7 to 2.2). The preview of taking back is not: 2.2 to 2.5 s, from 7. One statement is still over 100 ms when a document has many lines: `SET CONSTRAINTS ... stock_movement_complete`, about 16 ms a movement, 325 ms for ten lines delivered straight (20 movements).

## Still open, with what each would give
- The program asks its policy about 220 times a press, each answer read live on purpose: 0.4 to 0.5 s, half of it planning. A named statement would save the planning; it is the permission reader, so not touched here.
- Per movement, `stock_movement_complete` reads the design once more for the names of four columns. Only a copy kept in the transaction would avoid it, and the brief allows none.
- The program's side (item 2 of the brief): the stock book and the basis are read again after the locks are taken. That is what makes the yes safe; I could not prove any of them needless, so all stay.
- The stock book reads every movement of the company for one press: now about 0.1 ms each, so 10,000 movements cost about a second. A book of the pressed items alone is a new design.

## Proof
- `stock-speed-answers`, `stock-speed-direct`, `stock-speed-plain` (new), and inside `stock-tracking-take` (serials, a lot) and `stock-dimensions-selling-unit` (cases and pieces): each stock statement of a press is answered twice in the same transaction, by the old text (`test/helpers/stock-speed-before.ts`) and the live one. Compared: rows or refusal word for word; for a statement that writes also all stock facts, costs, outcomes, journal lines with their marks, and the locks held. Receive, ship, move, put back, send back, count, scrap, paired deliveries, with and without stock books; then 32 random sets of rights over every route.
- The comparison itself was tried: one word more in the book's answer turns it red.
- A cost nobody knows is refused by these companies before the database is asked; `count-books` covers a held one, compared too.

## Controls
None new: no new rule. Thirteen older ones point at the live text in 0331; three of them have new words for the same harm. Nine were run red and restored here: `x22-movement-anchor`, `-outcome`, `x22-transfer-fact-values`, `role-choices-reading-is-not-pressing`, `job-part-comes-back`, `job-chosen-is-still-asked`, `unit-stock-book-history`, `unit-stock-history-proof`, `x9-return-scope`. NOT run, for the orchestrator: `bs1-booked-unit-shipped`, `document-books-setup`, `stock-setup-release-key`, `receipt-books-route`.

## Gates
- Types, lint, `regen-shared --check`, database snapshot check (327 migrations): green.
- PostgreSQL, 15 files green on the last code: the three new ones, `stock-tracking-take`, `stock-dimensions-selling-unit`, `count-books`, `document-stock-return`, `part-for-record-hold`, `-races`, `waiting-stock`, `line-stock-hold`, `holds-equal-figures`, `batch-271-waiting`, `result-marks-same`, `direct-delivery-freight`.
- 14 more ran green with the comparison switched on from outside, no answer changed: `batch-272-direct`, `stock-accounting-rails`, `document-stock-issue`, `-valued`, `-part-return`, `-part-return-books`, `stock-books-receive`, `supplier-return-books`, `unit-stock-costs`, `role-choices-stock`, `merge-stock`, `stock-cost-back`, `direct-delivery-money`, `waiting-stock-back`.
- Unit 6,606 passed, walkthroughs 511, compile time 5, compiler 238, integration 480, architecture 404 and 44.
- Red here, not from this packet: three of `zone-data-entries` and one of `determinism` want Node 22.22.2 (here 22.24.0); `new-change-kind` is red at the base `2d55460ef` too and needs an owner. `pack-postgres-shards` was red after the merge and is green since the tag was packed.
- For the orchestrator to run: `test/architecture/test-lock-observability.test.ts`. One of its tests cannot be refused as root, and the run was stopped inside this file.
- Not run: the click-through tests, the full run.

## Test it yourself
1. Open a company whose supplier delivers to the customer, and an arrival marked for a job's line.
2. Press Receive: the review stands there in about two seconds instead of four or more. Confirm it.
3. Send the goods back: the review took seven seconds, now a little over two. The amounts and words are the ones you know.
