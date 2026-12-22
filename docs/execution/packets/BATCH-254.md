# BATCH-254 — nine finished pieces joined onto batch 253

Status: IN PROGRESS (nine pieces joined and pushed; the lane's gates are still running)
CI tier: pending full
Branch `packet/BATCH-254` from `origin/packet/BATCH-253` `3fe4ec9f6` (not yet in main). Integrator lane: no new feature. New rights come only from accepted packets: the owner seat's document and customer-link rights (0233, the owner's yes of 2026-12-22 17:36 UTC) and the new right to send goods back (0234), which the owner seat also receives because it names every permission. Critical: migrations 0231 to 0234, stock posting, grants. Stops: none.

## Merges, each its own commit
1. older-controls-254 `a970f63e3` (tests and evidence). 2. RETURN-PART-1 `34b396315`. 3. TAKE-QUANTITY-1 `650485b10`. 4. SUPPLIER-RETURN-1 `e74417550`. 5. OWNER-PURCHASE-2 `2ce80aab9`. 6. SIGNED-MOVE-1 `9a8c86da4`. 7. DOC-GRANTS-1 `cc2ab43ba`. 8. REPAIR-EDGES-1 `3e4c1a27d`. 9. NARROW-SCREENS-1 `7d51dca8d`.
**Not joined: piece 10, APPROVAL-FORM-2 `80cc687ae`.** The notes make it wait for the line "APPROVAL-FORM-2 controls green"; it had not appeared when this was written.

## Numbers
- Migrations: RETURN-PART-1 0231, SIGNED-MOVE-1 0232, DOC-GRANTS-1 0233, SUPPLIER-RETURN-1 0234 (0232, then 0233, in the merges between, because the runner refuses a gap). No function is restated by two of the four (checked by script); 0227 to 0230 restate none of theirs.
- Readers: RUNNING_CHARGE_SURFACE_READER keeps 144, STOCK_PART_RETURN_OPERATION_READER 145, SIGNED_MOVE_OPERATION_READER 146.
- Shards: 203 document-stock-part-return, 204 its rule, 205 line-stock-part-return, 206 part-return-books, 207 supplier-return, 208 supplier-return-cents, 209 owner-clicks-part-purchase, 210 signed-move, 211 record-invoiced, 212 narrow-screens, 213 narrow-screens-staff, 214 narrow-screens-charges (new).

## Binding notes, answered
- **RETURN-PART-1.** (1) Reader 145. (2) Red first, on PostgreSQL and in the unit file: 2 of 6 back read 6 and 6. `lineStockFigures` and `line-stock-position-read.ts` now count a return's own lines: 7 taken and 2 back read 7 taken, 2 put back, 2 owed. A return without lines still means everything still out. Two controls. (3) 0231, entries re-pointed. (4) Nothing publishes `documentStock/v7`: only the test helper names it. The slice 3 conditions stay open.
- **TAKE-QUANTITY-1.** Notes 1 and 2 belong to packets that are not here. Note 3 for the owner: finish or withdraw waiting staff reviews before installing this version; several review sentences changed.
- **SUPPLIER-RETURN-1.** Its 0223 copy is gone; the two controls on 0225 keep that path. No other piece changes the release, so its one new release is the join's (`check:app-release` clean). 21 older PostgreSQL files list the receiving factory without the new one: (running) The cent rule is still written twice (`inventory-valuation.ts`, `document-stock-cost.ts`): follow-up.
- **OWNER-PURCHASE-2.** Red first: the page offered 6 to bill where 3 were left. "Left to bill" and "unbilled" now take off what went back, read through the person's own movement list; if that cannot be read, no figure is given and the page says why. **Not reachable today:** a supplier return exists only for the built-in goods receipt, this page only for owner-built arrivals; the reader is proven on a real return. The step that lists an unreadable bill type has its test and control. Wording: "its lines can be recognized over months".
- **SIGNED-MOVE-1.** 0232, eight entries re-pointed; record: 14 controls, claim at the accepted head.
- **DOC-GRANTS-1.** Status carries the owner's yes; "Undoing it" says a new migration must put back the 0192 function and revoke the rows. No grant changed. Two printed fields with one name are told apart by their record type, on the PDF line and the "Access change" line (test). CONTRACT-DRAFT-1 is not here.
- **REPAIR-EDGES-1.** No piece here changes the billing key's order: the record is still in fourth place (`billKey`). INVOICED-READ-INDEX-1 stays owed.
- **NARROW-SCREENS-1.** Its block is still last in the shared stylesheet. The pair rules no longer need `.standalone__card`; one renderer (`review-pairs.ts`) serves the posting page, the charge preview and "Review lines to add", and the assistant's card has the same pairs at every width. The walk of the charge preview is a file of its own, because it needs a priced agreement. A printed page gets no extra room. Golden written again. The AI-IMPORT-S1 table is not here.

## Found at the join
- The first version of the "went back" reader gave up on quantities stored at 18 decimals; the PostgreSQL case caught it.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
(running)

## Controls for GitHub
Run red and restored here: (running)
To run there, 140 new, changed or re-pointed (SUPPLIER-RETURN-1's twelve never ran on GitHub):
`BATCH-254` b254-part-back-counted-as-part b254-part-back-not-whole-slip b254-returned-goods-left-to-bill b254-returned-goods-not-found b254-unreadable-bill-type-dropped b254-charge-preview-unnamed-figures; `SUPPLIER-RETURN-1` all 12; `RETURN-PART-1` all 14; `SIGNED-MOVE-1` all 14; `REPAIR-EDGES-1` all 12; `OWNER-PURCHASE-2` all 8; `DOC-GRANTS-1` all 6; `NARROW-SCREENS-1` all 5; `X9-RECEIVE-BOOKS-1` all 11 receipt-books-*; `INV-BOOKS-RECEIVE` books-reconcile-names-cent books-reconcile-company books-release-before-receipt books-reconcile-entitlement-amount books-reconcile-clearing-account books-release-entitlement-lock; `ORDER-SHIPMENT-BOOKS-1` ship-books-movement-role ship-books-zeroed ship-books-pool ship-books-held ship-books-specific; `BUILDER-RESERVE-LINE-FIGURES-1` line-returned line-fresh-pass line-reference-echo line-negative; `BUILDER-ISSUE-BOOKS-1` document-books-retire document-books-cost document-books-mirror; `JOB-PROFITABILITY-1` jp1-report-ties jp1-company; `JOB-PROFITABILITY-2` jp2-record-complete jp2-record-ties jp2-own-record; `COST-OBJECT-SOURCES-1` cos1-panel-once cos1-panel-not-included; `COST-OBJECT-SOURCES-2` cos2-put-back-not-counted; `X9-RECEIVE-1` document-receive-review document-receive-plan document-receive-sign; `X9-S2-RETURN` x9-return-source x9-return-scope; `X9-S3-VALUED` x9-valued-mirror x9-valued-unique; `UNIT-STOCK-2` unit-stock-neutral-decision unit-stock-before-books; `OWNER-DISTRIBUTION-1` returned-slip-wrong-cost slip-past-the-order; `PARTS-FROM-STOCK-1` lsk-c13-stray-uncounted; `SIGN-SLOT-CUSTOMIZE-S2` sign-slot-issuer-authority; `SIGN-SLOT-CUSTOMIZE-S3` sign-slot-wrong-signer; `OWNER-SEAT-1` owner-seat-tenant-predicate; `OWNER-JOURNEYS-3` sale-preview-read-from-page; `TAKE-QUANTITY-1` typed-quantity-sent; and from older-controls-254 (green in 51081170884 and 51089401132): g15-default-civil-day g15-delivery-interval linked-step-return-no-time import-deferred-module-refusal reports-company-index-floor reports-company-index-admission linked-table-locked-before-grant presentation-muted-on-tint ui-gaps-task-sentence-shown.

## Not verified
(running)

## For the owner, two sentences each
- **Older controls.** Nothing changes for you. Checks that had stopped testing anything now test it again.
- **Part returns.** The books can now take back part of what left stock, at the cost it left at. There is no button for it yet.
- **Take a quantity.** Taking parts now names the unit, for example "7 EA left to take". The approval text says that a person chooses how much.
- **Supplier returns.** Goods received but not yet billed can go back to the supplier from the purchase order. You have this right; give it by name to anybody else.
- **Purchase in parts.** You can design a supplier or customer credit note by clicking. A bill says what is already billed and what is left.
- **Signed moves.** An action can wait until the customer has signed. While it waits, the page says how to get the signature.
- **Documents.** You can open, make, send and void documents without the hosting company, as you agreed. No colleague gets this.
- **Repairs.** A record shows what was invoiced from it, and the invoice links back. Refusals say which status is needed.
- **Phones.** Every figure you confirm is on the screen with its name. Buttons are large enough for a thumb.

## Test it yourself
1. Purchase order: receive 10, Select the receipt, Return to supplier, type 3, confirm: the order shows 7 received. Bill: the bill is for 7.
2. In a browser window 390 wide, press Generate charges on an agreement: each charge reads as Price rule, From, To, Amount before Confirm.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/line-stock-part-return.test.ts` (a minute): 6 taken, 2 back, 2 owed.
