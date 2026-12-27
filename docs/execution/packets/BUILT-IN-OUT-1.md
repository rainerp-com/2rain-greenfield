# BUILT-IN-OUT-1 — The application ships no order, slip, invoice, bill or payment of its own

Status: IN PROGRESS (tests run in batches on GitHub; no full run and no review yet)
CI tier: pull request
Branch `packet/BUILT-IN-OUT-1` from `packet/BATCH-278L` 0802053dc. With TESTS-MOVE-1. Owner, 2026-12-12: nothing built in; 2026-12-26: "just take them out right now".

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

- Found by the removal: the built-in receipt was the only record that brought goods in at a cost, so a starter offered a step that takes stock at cost and then refused it. Such a step now waits and names the starter's step that brings goods in at one (`costWaits`, `starter.ts`; it reads the step's stock kind, never its name). The distributor starter goes live in six rounds, not five.
- Found by the removal: a workflow could still start on "a goods receipt is posted", which nothing in the application posts now, so it was accepted and never ran, and the assistant offered it. It is offered and accepted only where a record posts it (`postsGoodsReceipts`); a company starts workflows on its own records.
  A company that already has a live workflow with that start keeps it, idle. Nothing starts it, and the Customize page says so ("Nothing starts this workflow any more") with what to do. The refusal is for the change being saved only: its history is read as before, its next change is saved, and the start alone never stops its move to a new version. OPEN, for batch 284 (CODE-FLOW-1): a workflow that also READS the old receipt names a read that is gone, and the upgrade report stops on it. That packet builds the one general rule (company code rests and says so; it never stops an upgrade, a publish or a page); no second one is built here. The test of this case comes with whichever of the two lands second.
- Found by the removal: the assistant asked before a plain rename of a customer or an item, because the application now declares the prices of its catalog and the undo check took every field of the lists it names for something that acts on a value. It takes the fields a price follows from, not the names shown (`reversibility.ts`).
- Found on the way, not from the removal, and handed to batch 281: the last page left in a menu group stood under the group's name (cure 8c73eb9de, taken from there); a link used in a nested "when, then" rule could not be changed later (cure 6bb6955fe, two files, for 281 to take).
- An owner must design what brings goods in at a cost before a job or order takes them at one; the form says so. The owner journeys now do it in that order.

## Not done here
- The posting code still recognises old receipts, shipments, invoices and bills (`inventory-posting-service`, `goods-receipt`, `fulfillment*`, `receiving*`, `settlement*`, the payables and receivables executors, the commercial and shipment cost reads). No shipped page reaches it. It reads its names from `retired-order-bindings.ts`, which may only shrink.
- 395 of 2,077 test files, twelve browser specs and two demo servers run on a frozen design, `test/fixtures/orders-design`, that never ships and is never edited. A test asks for it with one first import, `use-orders-design`; the exit test counts them, and the count may only shrink.
- 82 expected-red controls went, with the tests or pages they ran on: all of ORDER-BINDINGS-2, ORDER-FIELDS-RUNTIME-1, ORDER-RELEASE-1, ORDER-STOCK-BOOKS-1, ORDER-STOCK-FIELDS-1, RECEIVE-ROLES-1, SECTION-BLOCKS-s1 and SHIP-ROLES-1, and some of ORDER-COST-FIELDS-1, ORDER-COST-READS-1, ORDER-RECEIPT-ORIGIN-1, RECEIPT, COST-HOME-1, BOM-5 and REPORTS-1-s2. Most guarded the old posting code named above, which no shipped page reaches; that code has no executable evidence for those claims until it goes. `receipt-binding-action-drifted` (auth) now reads a bookkeeping right.
- Releases recorded on the frozen design (`company-rule-pins.json`, `stored-reads/`) were taken again. Before that, both tests passed on it with its full 21-entry history; only release roots and what holds them moved, and no engine read did.
- Existing demonstration databases with built-in orders are set up again, not carried over (pre-tenant).
