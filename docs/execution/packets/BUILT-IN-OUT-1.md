# BUILT-IN-OUT-1 — The application ships no order, slip, invoice, bill or payment of its own

Status: BUILDING (step 1 joined; step 2, the tests that never ran, is running)
CI tier: pull request
Branch `packet/BUILT-IN-OUT-1`, on main `5d5a975dd` (batches 282 to 285 and the screens). With TESTS-MOVE-1. Owner, 2026-12-12: nothing built in; 2026-12-26: "just take them out right now".

## RULE ZERO first
Which blocks make these pages: record types with lines, linked documents, priced lines, stock actions, settlement, credit limit, papers, numbering. Can a company build the same in Customize: yes, `tryStepsOn` (33 steps) applies and compiles on the shipped application, and the ready-made set (STARTER-2) takes the same steps by clicking.

## What went
- `packages/domain/src/sales` and `packages/domain/src/purchasing` (8,868 lines); their editors, Lists, tiles, scan targets, child reads, immediate edits and menu places in `domain/src/app`; the shipment and invoice cost reads in `inventory/valuation.ts`.
- `apps/web/src/receiving-section.ts`, `sales-section.ts` and the application-extension seam of the page runtime, which had no other user.
- 104 permission bindings. The release: 22 record types (was 40), 69 pages (was 123), 0.8 MB (was 1.8 MB), re-baselined (ADR-0066).

## What stays, and where
- Holds of stock (`reservation`, `reservation_balance`) are the Stock module's: `domain/src/inventory/holds.ts`. The ids did not change; the link to a sales order line is gone.
- Stock by item and the Buying worklist count stock and holds; a company's own orders join them as before (HOLDS-HOME-1).
- Shared lists stay: customers and suppliers, items, locations, stock, counts, price lists, tax codes, companies, books.

## The join of main, 29 December
- An edit of main in a deleted file: one, `cost-home-shipment.test.ts`, only its shard number. It stays deleted; no cure was lost. `applicationExtension` has no new use.
- The release did not change (main added nothing to the design); compiled again and checked. `starters.json` is main's.
- **Three faults on a company's own records, found by standing main's new tests on them, cured in the engine, never by a page:**
  1. "What is free at each place now" (`stock:source.free_now`) was gone: it rested on a list of the old sales module. It rests on any list of what is held.
  2. "What for" in the report on movements said nothing for a company's own arrivals and takings: bought and sold read 0. Every posting role has its word (`MOVES`, `stock-sources.ts`), two new ones among them.
  3. The value of a lot was shown as none to somebody who may not read what the goods were bought on. The column is "not shown to you" (`costedBy`), and what is left is said to be a part.
- Of 104 database tests that main added, 92 passed as they were. One stands on the company's own purchase and arrival now (`import-rows-clicks`), two on `own-stock-world` (`source-report-stock`, `source-rights-everywhere`); three were waits that ran out on a busy machine and passed on a quiet one, with a fourth (`step-buttons-clicks`). Seven unit tests got their setup; two pins were proved on the old design first and then taken on the shipped one.
- **New on the frozen design, seven (409 is 416 now):** `company-moves`, `-beside`, `-booked`, `-numbers`, `-owed`, `-refused` measure the books of two companies on receipts of the old posting code, in the world that 20 frozen tests share; they move with that world. `workflow-old-receipt` is about the old receipt itself. `order-entry-fixture` no longer brings the old design along (`order-entry-server` does, for the browser specs).
- The new block of batch, on a company's own records, and the test: search over everything `find-anything`, `find-and-notice-clicks`; notices `notice-to-a-person`; bills waiting for a yes `bill-approval`, `bill-control-goods` (the purchase set every company can start with); bank files `bank-file`; the invoice between companies `own-company-bills`, `-published`; goods between companies `company-moves-step`, `company-moves-bill`; reports from the books `source-report-books`, from stock `source-report-stock`; cash `cash-flow`, `report-days`; credit limit `credit-limit`, `starter-complete-trading` (the ready-made set); lists over anything `source-lists`, `open-documents`. `ready-made-set-sources` holds that no engine source and no engine button of before is missing, as it ships and with the ready-made set.

## What was found by the removal
- Found by the removal: the built-in receipt was the only record that brought goods in at a cost, so a starter offered a step that takes stock at cost and then refused it. Such a step now waits and names the starter's step that brings goods in at one (`costWaits`, `starter.ts`; it reads the step's stock kind, never its name). The distributor starter goes live in six rounds, not five.
- Found by the removal: a workflow could still start on "a goods receipt is posted", which nothing in the application posts now, so it was accepted and never ran, and the assistant offered it. It is offered and accepted only where a record posts it (`postsGoodsReceipts`); a company starts workflows on its own records.
  A company that has one keeps it. `workflow-old-receipt` proves it end to end: one that nothing starts and one that also reads the old receipt both let the new version in, rest, say so in Customize, and the company saves and publishes on. This is the one rule of batch 284; no second one was built. Filed: the approver is told of the one that loses its read, not of the one that only loses its start; the Customize page says both.
- Found by the removal: the assistant asked before a plain rename of a customer or an item, because the application now declares the prices of its catalog and the undo check took every field of the lists it names for something that acts on a value. It takes the fields a price follows from, not the names shown (`reversibility.ts`).
- Found on the way, not from the removal, and handed to batch 281: the last page left in a menu group stood under the group's name (cure 8c73eb9de, taken from there); a link used in a nested "when, then" rule could not be changed later (cure 6bb6955fe, two files, for 281 to take).
- An owner must design what brings goods in at a cost before a job or order takes them at one; the form says so. The owner journeys now do it in that order.

## Not done here
- The posting code still recognises old receipts, shipments, invoices and bills (`inventory-posting-service`, `goods-receipt`, `fulfillment*`, `receiving*`, `settlement*`, the payables and receivables executors, the commercial and shipment cost reads). No shipped page reaches it. It reads its names from `domain/src/retired-order-bindings.ts`, which may only shrink.
- 402 of 2,247 test files, twelve browser specs and two demo servers run on a frozen design, `test/fixtures/orders-design`, that never ships and is never edited. A test asks for it with one first import, `use-orders-design`; the exit test counts them, and the count may only shrink.
- 82 expected-red controls went, with the tests or pages they ran on: all of ORDER-BINDINGS-2, ORDER-FIELDS-RUNTIME-1, ORDER-RELEASE-1, ORDER-STOCK-BOOKS-1, ORDER-STOCK-FIELDS-1, RECEIVE-ROLES-1, SECTION-BLOCKS-s1 and SHIP-ROLES-1, and some of ORDER-COST-FIELDS-1, ORDER-COST-READS-1, ORDER-RECEIPT-ORIGIN-1, RECEIPT, COST-HOME-1, BOM-5 and REPORTS-1-s2. Most guarded the old posting code named above, which no shipped page reaches; that code has no executable evidence for those claims until it goes. `receipt-binding-action-drifted` (auth) now reads a bookkeeping right.
- Releases recorded on the frozen design (`company-rule-pins.json`, `stored-reads/`) were taken again. Before that, both tests passed on it with its full 21-entry history; only release roots and what holds them moved, and no engine read did.
- A company with old demonstration data is set up again: the planner refuses a version that drops the old tables, and nothing is carried over (pre-tenant, ADR-0066).
