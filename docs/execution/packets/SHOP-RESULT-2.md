# SHOP-RESULT-2 — The marks on goods: sold, used, back, counted, scrapped, later costs, price difference, finished

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/SHOP-RESULT-2` from `packet/SHOP-RESULT-1A` 4305e5548. Critical: money, one migration (0330; 0326 in the lane). Design: SHOP-RESULT-1, slice 2, whole. "Shop" is only an example; the company names its own kind. No question is open here; no role, permission, account kind, table or tax rule is new. One new question of the stock pages is granted to the runtime: `platform.stock_marks_shown`, which answers only names this person may read. Joined in BATCH-275 at `e91edda58`.

## What a person gets
1. **Customize, "Result by..."** also offers what goods name: a link the owner added to the lines of a stock document, to the document, to the record the goods are for (a job, an order), or to a place ("Goods of each Location, when nothing else says it"). They decide in that order. A place can only name a list all companies share.
2. **The cost of goods stands on that shop**: sold, used, delivered, back whole or in part, counted, corrected, scrapped, a cost that arrives later, the price difference of a supplier's credit, a job finished into stock. What nothing names is "Not marked" and stops nobody.
3. **It stays as it was when the goods went**, also when the shelf is another shop's by the time the books take it, the goods come back or freight is added.
4. **The page says it before the yes**: a column "Shop" for a take, a count, scrap and a supplier's credit; in the sentences of a later cost and of a finish. Who may not see shops reads "a shop you may not see".

## How
- **One place fixes the mark.** Each stock posting writes one row into `stock_accounting_obligations` before it books, also when it has to wait. A trigger there works out the marks of its movements once and keeps them (`marks`). What takes a movement back copies that movement's. Release, later cost and price difference read the row, never the place again (H9). No lock is taken on the shop (H7).
- **The repair of 1a.** `stock_cost_claims.taken_from` says what a cost is taken from; `ledger_mark_copied` finds each mark on that bill line, on goods the cost follows, or on the lines that name the job. A job is copied there too and no longer asked again.

| Door that books income or cost | Stated again from its last text | Mark |
|---|---|---|
| Goods sold, used, delivered; a held one released | `stock_books_write` 0202 | fixed on the movement; the job is asked as before |
| Goods back, whole, part, held | none | the original entry's |
| Count, correction, scrap, damage | `stock_book_difference` 0309 | fixed; its undo claims them too (trap b) |
| Later cost, its undo | `stock_cost_plan`, `_journal`, `_add` 0261 | goods gone: by job and mark; the bill's line: its own |
| Finished goods, their undo | `stock_finish_lines`, `_plan`, `_book` 0288 | the lines the cost stood on, each line its own goods (H1); the guard asks for the job (H2) |
| Price difference on a supplier's credit | `open_item_post_credit_plan` 0317, `supplier_credit_void`, `supplier_credit_complete` 0251 | that of the goods when they came in, one line for each; the void claims them too (trap d) |
| The proof of a copy | `ledger_mark_copied` 0326; `ledger_mark_derived` and `ledger_write_entry` are not touched | |
| Words only | `stock_cost_charged_on`, `stock_cost_review` 0261, `stock_finish_review` 0288 | |
| Goods in, sent back, moved, merged, opening stock | none | none: balance accounts |

- Without such a link the trigger returns after one read, and nothing else changes: `goods-marks-same` compares today's text with the earlier one in one database, digests included: the entries of a released take, a count and its undo, and the plans of a later cost, a finish and a supplier's credit. It does not book those three, nor void a credit. Reader 241 only with `ledgerDimensions[].goodsLinks`.
- **Company B**: release, offers, prompt, schemas and approver's text are the same; the assistant's description of the kind has new words (one pin of `company-rule-pins.json`).

## Where the code differs from the design
- H6 says "later cost, finish: not asked again". True only from this packet on; the kernel note and 1a's record are corrected. The design's own text stands on `packet/SHOP-RESULT-1` and was not edited.
- The mark is kept on the obligation of the posting, by movement, not on the movement's row: that row exists for every booking, before it, and cannot change.
- The order has one step more, the record the goods are for, because a take names its job and not a shop.
- Two marks of one credit can cancel out (10.00 and -10.00). The check at the end of a credit refused that; it now leaves an account at 0.00 out.

## The review
REVISE at 29ce20249 (`claude/review-SHOP-RESULT-2`), one point, repaired; ACCEPT at the second reading, joined at `e91edda58`.
- **B1.** After the owner rolled the kind back, a supplier's credit of 90.00 for goods of 100.00 from North's shelf was refused (`ledger.dimensionKind`): 0330 proved the difference as derived. It is a copy, so the branch now stands in `ledger_mark_copied`, bound to the credit's claim of the same transaction and to goods that went back; `ledger_mark_derived` keeps 0326's text. The test turns the kind on and rolls it back through Customize, posts the credit (North 10.00) and voids it (0.00). Red before, green after.
- **Other copied marks after a rollback.** By reading every caller of the writer: no other one is asked of the live release. A released or partly returned take, a count, a later cost, a finish and months are proved first; whole undos copy the stored sets. Three things beside it, not changed here:
  1. A customer's credit of invoice lines (1a, `open_item_marked_facts`) finds the marks by the live release's links. Rolled back, it is posted as "Not marked" and the invoice's income stays on North; where that invoice has marked months it is refused (`recognition.creditRecord`).
  2. The job of a take that waited for the books is asked of the live release when it is released, as before this packet.
  3. With the kind rolled back, a page that still names a mark in words says "a shop you may not see".

## Filed
No test with two kinds at once, or with the link on the slip or on a count's own paper. The page of a count's undo has no shop column. The proof of a later cost can walk all movements of an item.

## Limits, listed
- What went before the link was chosen has no mark, nor has what comes back of it; the same for the price difference of goods that came in before.
- A place is asked itself, not the place above it: each shelf names its shop.
- A slip does not follow its order's shop unless the order is the record the goods are for. The company's own places cannot be the kind themselves.
- The shop shown before the yes is not part of the yes: moved to another shop in that moment, the goods count for the new one.
- Built-in shipments (`shipment_post`) in the books use the same writer and row; no test here ships one with a mark.

## Controls
`test/evidence/SHOP-RESULT-2.expected-red.json`, eleven, all run red for their declared reason and restored: `goods-kept-as-they-went`, `goods-record-before-place`, `goods-finished-once` (it shows the 200.00), `goods-finish-asks-for-the-job`, `goods-finish-not-asked`, `goods-count-undone-whole`, `goods-credit-undone-whole`, `goods-credit-by-shop`, `goods-credit-copied` (new with B1), `goods-later-cost-follows`, `goods-copied-not-asked` (it shows 1a's refusal).
33 older controls follow their function to 0330; none was deleted. Three have new text and ran red and restored: `count-books-mirror`, `late-cost-closed-month`, `job-chosen-is-still-asked`. With the repair `job-chosen-is-still-asked` moved to the new branch, and `late-cost-on-its-record` declares the words its put back fails with today (the same fault); both, the new control and the four whose tests grew or share them ran red and restored. The other 29 were NOT run red here, for the orchestrator: MAKE-STOCK-1 (9), FREIGHT-COST-1 (8), SUPPLIER-CREDIT-1 (3), COST-OBJECT-SOURCES-1 (2), SALES-TAX-T7A (2), one each of BUILDER-ISSUE-BOOKS-1, COUNT-BOOKS-1, INV-BOOKS-RECEIVE, JOB-MARK-1, OWNER-REPAIR-1.

## Gates
Sandbox, Node 22.24.0 (the pin is 22.22.2), PostgreSQL 16, en_US.UTF-8.
- New: `goods-marks-taken` 10, `-finished` 4, `-later-cost` 4, `-counted` 4, `-credit` 4, `-same` 7 (with the tests that hold them); unit `goods-marks-customize` 5.
- 75 PostgreSQL files around it, all green: `stock-finish*`, `stock-cost*`, `count-books*`, `supplier-credit*`, `result-marks-*`, `migrations`, both grant lists, three in a real browser and others. 64 of them ran before the last small change of 0330 (a shop is looked up once a posting, not once a line); the new six, `count-books`, `stock-cost-additions`, `document-stock-issue`, `shop-stock-pick`, `result-marks-bill`, `-credit`, the grant lists and the three browser files ran after it.
- All unit and compiler files. Red, and red on the base too: `link-set-later` 1, `declare-held-money` 1, `part-pairs` 1, "stage 1 is under 16,384 B" (16,877 B as before), and with this Node `determinism` 1, `pause-rent-amounts` 1, `zone-data-entries` 3. `compile-perf-combined` and `performance-budget` ran out of time on the busy machine and are green alone.
- Architecture: green but for what needs Docker or a user who is not root: `dependency-boundaries` (it hung and was stopped), the four "ephemeral PostgreSQL is removed after ..." tests, `repository-hygiene` 9, `tenant-completeness` 8, `test-lock-observability` 8 and 20. All but the first were seen red on the base or say "docker" themselves.
- Typecheck, eslint, prettier, boundaries, app release, `regen-shared --check`, static check of all 7,745 controls: green. `db/schema.snapshot.json` made again.
- Time to work out the marks of one posting, on a loaded machine: 7 ms without a kind, 35 ms with one, for 1 line or 100.
- After the repair (Node 22.22.2), green: the six new files, the seven `supplier-credit*` (four of them in a browser), `result-marks-credit`, `-same`, `application-grants`, `engine-grants-explicit`, `migrations`, 36 unit and live-target tests, types, eslint and prettier of the changed files, `regen-shared --check`, static check of all 7,746 controls. The other files of the list above were not run again.
**Not verified:** full CI; the form clicked in a browser; the fresh-tenant picture (after the join); a built-in shipment with a mark.

## Repaired on the way
`scripts/new-change-kind.mjs` found no place for a new change since 1a (its test was red on the base). 1a's unit test took a helper that can start a database, so `test-lock-observability` 16 and 17 were red; the designs now stand in files of their own.

## Join
Migration 0330, reader 241 and PostgreSQL shards 556 to 561 are provisional. Whoever restates a function of the table starts from 0330. Both pictures of the database again after the join.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/goods-marks-taken.test.ts` (three minutes), then `-finished`, `-later-cost`, `-counted`, `-credit`, `-same`: every amount of the brief.
2. In the local demo: add a shared list "Shop", a link to it on Location, then Customize, "Result by...", and tick the place. Take a part for a job: the review shows the shop of the shelf beside it.
