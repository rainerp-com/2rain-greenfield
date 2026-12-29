# BUILT-IN-OUT-1 — The application ships no order, slip, invoice, bill or payment of its own

Status: BUILT (gates green in lane; both reads are done, their points are cured; the full run and the owner's yes are still owed)
CI tier: pull request
Branch `packet/BUILT-IN-OUT-1`, on main `5d5a975dd` (batches 282 to 285 and the screens), with batch 286 at `0d9effdda` and `packet/BUILT-IN-OUT-1-TESTS` at `d7fd3d9f3` joined. With TESTS-MOVE-1. Owner, 2026-12-12: nothing built in; 2026-12-26: "just take them out right now".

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
- **Three faults on a company's own records, found by standing main's new tests on them, cured in the engine, never by a page:**
  1. "What is free at each place now" (`stock:source.free_now`) was gone: it rested on a list of the old sales module. It rests on any list of what is held.
  2. "What for" in the report on movements said nothing for a company's own arrivals and takings: bought and sold read 0. Every posting role has its word (`MOVES`, `stock-sources.ts`), two new ones among them.
  3. The value of a lot was shown as none to somebody who may not read what the goods were bought on. The column is "not shown to you" (`costedBy`), and what is left is said to be a part.
- The 104 database tests that main added all ran on the application as it ships: 92 green at once. Of the other twelve, four were browser waits that ran out on a busy machine and passed on a quiet one, one was fault 3, one a setup (`import-rows-clicks`), six are below. `source-report-stock` and `source-rights-everywhere` stand on `own-stock-world` now. Seven unit tests got their setup; the pins of `rows-pages-replay` held on the old design first and were then taken on the shipped one; the assistant's prompt differs from main's only by the two new words of fault 2.
- **Nine tests are new on the frozen design (409 is 418 now), each for a reason:** `company-moves`, `-beside`, `-booked`, `-numbers`, `-owed`, `-refused` measure the books of two companies on receipts of the old posting code, in a world that older frozen tests share; the same move on a company's own arrivals is `company-moves-step` (with a new case: who may not read the arrivals is told no cost). `workflow-old-receipt`, `approved-amount-old-order` and `holds-equal-figures` are about the old receipt and orders themselves. `order-entry-fixture` no longer brings the old design along; `order-entry-server` does, for 24 browser specs.
- What batches 283 to 285 built, on a company's own records, and the test: search over everything `find-anything`, `find-and-notice-clicks`; notices `notice-to-a-person`; bills waiting for a yes `bill-approval`, `bill-control-goods` (the purchase set every company can start with); bank files `bank-file`; the invoice between companies `own-company-bills`, `-published`; goods between companies `company-moves-step`, `company-moves-bill`; reports from the books `source-report-books`, from stock `source-report-stock`; cash `cash-flow`, `report-days`; credit limit `credit-limit`, `starter-complete-trading` (the ready-made set); lists over anything `source-lists`, `open-documents`. `ready-made-set-sources` holds that no engine source and no engine button of before is missing, as it ships and with the ready-made set.

## The tests that never ran
The list holds 227 names. All 227 ran in the sandbox: 218 green at once, 9 red, all 9 green now.
- **`batch-276-finish-rollback` holds another outcome than before, and the owner should know it.** When a company rolls back a record type that brought goods in at a cost, finishing goods and undoing a finish are refused until it is back. Nothing is half done: the unit and its 60.00 stay together, and go together afterwards. COST-HOME-1 wrote this down as open; with the built-in receipt gone it is what every company meets, and it is said before the rollback and in the refusal. A cure needs a migration (the review of a finish asks who may SEE a cost, not who may press), so it is not in this packet.

## The read of the program (REVISE at fcf3270df), cured without a migration
1. **A customer on credit hold.** On main the hold stopped only the built-in sales order, so after the removal "Put on credit hold" stopped nothing and the page still promised it. Now the rule a company sets on its own record type ("Rule on an action", stops at the credit limit) refuses while the customer is on hold: for every type that has the rule, in every company of the business, with a limit or without one, before the press and at it. **The yes that lets one through over the limit does not pass a hold.** Agreed work stays, but cannot become worth more. A type without the rule goes on. The page of the customer names the types a hold and a limit count for, and says "Nothing reads this yet" where there is none. Tests: `credit-hold-own` (own type, two companies, a type without the rule), `starter-complete-trades` (the ready-made set, by clicking).
2. **The reason "you may not see costs"** was known only for the old receipts. It is said for a company's own arrivals too, when goods go out and when they come back, and the page names the roles that can do it, never the reader's own. One test for it, `readsStockCost`, in every place. Test: `cost-reason-own`.
3. **A rollback says beforehand** that finished goods cannot be put into stock, and a finish cannot be undone, until the change is activated again; the refusal says the same, no longer that a right is missing. The migration that asks who may SEE a cost is a packet of its own. Test: `batch-276-finish-rollback`.
4. **B4. A cost typed on an item, before anything brings goods in at a cost** (the first day of every new company), was told to nobody, the owner too. Now whoever holds the owner's seat reads it, or every right to read the application has (so the installer of a trial reads it), and nobody else. As soon as a type brings goods in at a cost, today's rule stands alone. One rule for page, list, search, paper, export and worked-out price (`mayReadItemCosts`). Tests: `cost-home-first-arrival`, `role-sends-prices`.
5. Words that were not true any more, S1 to S5 of the read: cured. The two orders in the list of types Customize may extend stay for stored releases from before, and the list says so. S6: the executors of receiving, supplier returns, receivables and payables are still registered, no operation of the release leads to them; they go with the old posting code.

**For the owner to know.** (O1) Seeing an average cost, freight or what a finish cost asks now for the right to read the company's own arrivals, no longer for old bills and orders: somebody who receives goods and may read no bill sees average costs. (O2) A database set up with the version before is not taken over: nothing in it changes, it goes on with the old version, and whoever installs reads that the company has to be set up again and that what was built in Customize has to be made again (`release-from-before`). List the trial companies before this lands.

**QUESTION FOR THE ORCHESTRATOR.** The amounts of a stock count and of an opening stock are decided by the database (`stock_difference_costs_read`, 0342): before a company has a type that brings goods in at a cost, nobody may type or read them, the owner too, so an opening stock with a cost has to wait until such a type is live (`cost-home-first-arrival`: `counts` false for the owner). The smallest way is one migration that restates that function: while the release names no source, the owner's seat may. No new grant. Not done here.

## The join of batch 286
- Its engines name no built-in document. Clocked time, codes and scans, what waits for a yes, papers sent, turning a journal back, moving money, writing off and buttons ran on the application as it ships; nothing had to be cured in them. "What came in, by lot or number" (SCAN-1) says every kind of movement this packet gave a word.
- Setups given a company's own records, claims unchanged: the approval lists (`approve-by-amount-world`: a company's own order beside its claims and notes), `role-shared-form` (own orders use a contact), `record-codes-merged` (own order and arrival; also that an open order keeps the part). `customer-link-browser` was red before 286 already and in no list: its fifth document is a company's own now. `stock-routes-carry`, also in no list, goes to the frozen design as its unit sibling is: it lowers the posting plans of the retired receipt itself. One of 286 is new there: `scan-lines-kept-order`, two cases cut out of `scan-lines-kept-clicks`. They need the pop-up "+ New vendor" in a form and a price that comes with a scanned line, which only the editor of the retired orders had: **no record type of a company can offer "+ New ..." beside a link in its form yet. A block to build.**
- The ready-made set has 24 steps now, in six rounds of 1, 2, 3, 14, 3 and 1; what a round holds is named in `starter-complete`, `-fourth`, `-last`.
- The pins of customer B: compared as text with batch 286's own, the only difference is the two words for movements; then the words cured above (S3).

## The test half
`packet/BUILT-IN-OUT-1-TESTS` (accepted at `d7fd3d9f3`) has its own record: which claims stand on a company's own records now, and which are proved on the frozen design only.

## What was found by the removal
- Found by the removal: the built-in receipt was the only record that brought goods in at a cost, so a starter offered a step that takes stock at cost and then refused it. Such a step now waits and names the starter's step that brings goods in at one (`costWaits`, `starter.ts`; it reads the step's stock kind, never its name). The distributor starter goes live in six rounds, not five.
- Found by the removal: a workflow could still start on "a goods receipt is posted", which nothing in the application posts now, so it was accepted and never ran, and the assistant offered it. It is offered and accepted only where a record posts it (`givesOldStart`); a company starts workflows on its own records.
  A company that has one keeps it. `workflow-old-receipt` proves it end to end: one that nothing starts and one that also reads the old receipt both let the new version in, rest, say so in Customize, and the company saves and publishes on. This is the one rule of batch 284; no second one was built. Filed: the approver is told of the one that loses its read, not of the one that only loses its start; the Customize page says both.
- Found by the removal: the assistant asked before a plain rename of a customer or an item, because the application now declares the prices of its catalog and the undo check took every field of the lists it names for something that acts on a value. It takes the fields a price follows from, not the names shown (`reversibility.ts`).
- An owner must design what brings goods in at a cost before a job or order takes them at one; the form says so. The owner journeys now do it in that order.

## Not done here
- The posting code still recognises old receipts, shipments, invoices and bills (`inventory-posting-service`, `goods-receipt`, `fulfillment*`, `receiving*`, `settlement*`, the payables and receivables executors, the commercial and shipment cost reads). No shipped page reaches it. It reads its names from `domain/src/retired-order-bindings.ts`, which may only shrink.
- 456 tests, named in `test/architecture/frozen-design-users.json` (a list that may only lose lines), run on a frozen design, `test/fixtures/orders-design`, that never ships and is never edited. A test asks for it with one first import, `use-orders-design`.
- 82 expected-red controls went, with the tests or pages they ran on: all of ORDER-BINDINGS-2, ORDER-FIELDS-RUNTIME-1, ORDER-RELEASE-1, ORDER-STOCK-BOOKS-1, ORDER-STOCK-FIELDS-1, RECEIVE-ROLES-1, SECTION-BLOCKS-s1 and SHIP-ROLES-1, and some of ORDER-COST-FIELDS-1, ORDER-COST-READS-1, ORDER-RECEIPT-ORIGIN-1, RECEIPT, COST-HOME-1, BOM-5 and REPORTS-1-s2. Most guarded the old posting code named above, which no shipped page reaches; that code has no executable evidence for those claims until it goes. `receipt-binding-action-drifted` (auth) now reads a bookkeeping right.
- Releases recorded on the frozen design (`company-rule-pins.json`, `stored-reads/`) were taken again. Before that, both tests passed on it with its full 21-entry history; only release roots and what holds them moved, and no engine read did.
- A company with old demonstration data is set up again: the planner refuses a version that drops the old tables, and nothing is carried over (pre-tenant, ADR-0066).

## Gates
Types 0 (both halves), lint, format, unit, compiler, integration and architecture green on GitHub's quick run of `28d521ee6` (52476145282; only its gate is red, which waits for the full run). Controls: 82 went, two new (`bio1-value-kept-is-said`, `bio1-own-arrivals-are-received`), two repaired (`apa-order-amend`, `apa-next-raise`): all four red and restored. Release, demo release, shared files, shard packing and the stored layouts of a fresh tenant (both designs) and of the platform: checked, no difference. Main did not move while this was built.

## NOT verified
- No full run. The database tests outside the lists above did not run on this tree.
- Of the browser specs in `apps/web/test/browser` only three ran (`declared-list`, `order-lists`, `inventory-locations`), with the sandbox's own Chromium.
- The claims of the 82 controls that went, for the old posting code.

## Decisions
- The retired names moved from the provider back to the domain package: the check of new document names refuses them in shared code. `first-party-names.baseline.json` got nine lines for their new path; against main it falls from 4,009 to 3,978 uses.

## Test it yourself
Put a customer on credit hold and try to open an order of theirs, of a type with the credit rule. Customize, Stock by item, new report over "Movements of stock": receive goods on your own arrival, take some on a job, and read them under "Received" and "Taken or shipped".
