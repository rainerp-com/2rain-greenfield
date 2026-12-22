# OWNER-DISTRIBUTION-1 — An owner ships an order in parts, bills it and takes some back by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Base `origin/main` `817c849c7`. No migration, no permission or grant, no Critical-list file, no workflow dispatched. Shard 180 is provisional.

**Exists (file evidence, each step tried on the signed-in staff pages first).** Order with a per-slip limit, slip, whole-slip return (`apply/line-stock.ts`, `line-stock-draft.ts`); what is still owed per item, "Committed" on Stock by item (BUILDER-STOCK-REMAINDER-1); receipt at actual cost (BUILDER-SUPPLY-REMAINDER-1); customer bill, receipt, release, void; refund design and one-step refund (`component-registry.ts` "New customer refund"). Costs frozen per movement and a database read of them gated on the reader's own grants (`inventory_book_history`, 0101/0166/0168).
**Missing.** The Inventory value page knew built-in receipts only: owner-built stock showed "unvalued". A receipt dated before stock already shipped answered "Access denied". Billing what a slip took, and the other steps under Gaps.
**Slice.** The page reads the posted costs; the refusal says what to do; one clicked journey over the whole cycle; every gap listed.

## Claims

1. `owner-clicks-distribution`: an automated test, acting as the owner in a real browser, from a blank company and by clicking only, received one item in two lots (4 at CAD 2.50, 3 at CAD 3.25), opened an order for 10, shipped the 7 there, read 3 still owed, received 5 at CAD 3.10, shipped the other 3, was refused a slip past the order, billed CAD 35 and CAD 15, took payment of the first, put the 7 back at CAD 19.75 (what they left at, not the average), closed the order, voided that bill and refunded CAD 35 from the customer's own payment. The same hosting steps come first as in the sale (install, invitation, storage drafting on), and home and the invitation are opened by address. Request log one for one; debts exactly the two hosting steps.
2. After every movement Stock by item and Inventory value show quantity, what is owed, value and average cost; at the end the value page (CAD 25.95), account 1200 on the trial balance, and the stored movements are equal.
3. Inventory value shows the cost of owner-built stock only to a person who may read every input of that cost; otherwise the units stay "unvalued" (`staff-fresh-inflow`, priced: shown, then one read revoked, then withheld). Same database check as posting; nothing widened.

## Gaps (missing generic block; none built, each needs an engine block, a migration or money logic)

1. **Bill what was shipped.** "Bill lines" bills the full ordered amount whatever shipped. The journey types each bill by hand; nothing ties it to the slip, and "Bill lines" pressed afterwards, even on the closed order, still drafts the whole CAD 50 again (seen; a draft a person must still issue). Block: bill a slip's lines, quantity taken times the order line's price, once per slip, released by a return.
2. **Ship what is there.** A slip takes the whole remainder up to a limit typed when the order was entered; an open order cannot be edited, so an order entered with too high a limit can only be discarded and cancelled. Block: a quantity on the Take step (its input is the record alone).
3. **Still owed, per order.** The order page shows ordered quantities and slips, not shipped or left per line; only the per-item total is shown. Block: a read of `lineStockPosition` on the record.
4. **Return part of a slip.** Only a whole slip can be put back. Block: a partial mirror in the posting kernel.
5. **A return does not touch money, and still counts as owed** until the order is closed: release, void and refund are four separate steps, and no credit note exists for part of a bill.
6. **Every new design switches stock accounting off for each stock action** until the owner enables it again on the company page; meanwhile the value page says "unvalued" and stock actions answer "Access denied". Block: carry the enabled actions to the next release (migration).
7. **"Access denied" is also the answer when an action is not enabled**, because the database answers the same for both. Block: a named refusal from the read.
8. The starter chart has two cash accounts; a refund is refused until one is switched off by "Put account" (clicked in the journey).
9. Sentences left: Void's review names an internal capability (an existing test pins it); "Bill this Dispatch orders's lines onto an Customer bill" (stored in published designs); the refusal pages have no link back.
10. Built-in shipments, orders and invoices still cost owner-built stock as "unvalued" on their own pages (only the item page reads the posted costs).

## Controls (`OWNER-DISTRIBUTION-1.expected-red.json`; each run red and restored green in the lane)

`returned-slip-wrong-cost` (a return at the wrong cost), `value-page-off-the-posted-cents` and `value-page-loses-owner-cost` (page and ledger disagreeing), `slip-past-the-order` (more shipped than ordered), `distribution-request-beside-browser` (a step beside the browser). Withholding the cost has a test (claim 3) but no control here: the check is the database's own and posting's test fails first when it is removed.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)

- PostgreSQL: `owner-clicks-distribution` 1/1 (676 s with two other files running, then green twice more in its control), `owner-clicks-sale` 1/1, `owner-clicks-purchase` 1/1, `staff-fresh-inflow` 3/3, `staff-booked-inflow` 1/1, `document-stock-valued` 2/2, `staff-receipt-payable` 1/1, `from-blank-purchase` 1/1.
- Integration `surface-data-binding` 169/169. Contract `surface-runtime-contract` green. Unit, whole suite: 3362 of 3363; the one red only required a committed tree and is green on this commit.
- Architecture 394 of 401: six reds are identical on untouched `origin/main` (real docker, or a lease unwritable for root); the seventh was this lane's shard number, fixed and green since.
- `tsc --noEmit` (5120 MB) 0 errors; eslint and prettier clean on touched files; `expected-red validate` OK; `regen-shared --check` current.
- Not run: full CI, hosted runners, other PostgreSQL files, `apps/web` Playwright specs, the database volume peak in CI (the fixture uses `LINEAGE_INSTALL_VOLUME`; 293 MB of database and 336 MB of log seen in a longer manual session).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-distribution.test.ts` (about 11 minutes): `ok 1` and the two hosting debts.
2. By hand: receive an item on an arrival you built, open Inventory value: quantity, average cost and value show, and equal Inventory on the company's Trial balance.
3. Ship some, then receive with a Received at before that shipment: "Stock of this item has already moved at a later date and time ... Enter a date and time after that, then try again."

## Decisions

- The page uses the posting kernel's own reading of stored costs (`frozenCostBook`, moved out of `freezeStockCosts` unchanged), so the two cannot drift; without owner-built stock the page's figures are computed as before.
- The bills are typed by hand rather than faked with "Bill lines"; the double-billing risk is gap 1.
- The date refusal gets a sentence; "not enabled" stays "Access denied" (gap 7), as the page cannot tell it from a missing permission.
- Edits outside the topic: one listed code in `plain-refusals.ts`; `saveAndSend` exported; one optional field on `clickSupply`; the sale and purchase journeys now assert the value they could not read (RENTAL-FORMS-1 and UNIT-STOCK-2 also edit the sale). UNIT-STOCK-2 also edits `document-stock-cost.ts` or `serving-gateways.ts`; not the value page's read.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-DISTRIBUTION-1", "base": "817c849c77ad828ca59a619a2592d0365a972546", "head": "721cf49fcfd48dadce860d6bf44597c5492b3963", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/plain-refusals.ts", "package.json", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/frozen-cost-book.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/serving-gateways.ts", "scripts/run-matrix.sh", "test/evidence/OWNER-DISTRIBUTION-1.expected-red.json", "test/helpers/owner-clicks-designs.ts", "test/helpers/owner-clicks-distribution.ts", "test/helpers/owner-clicks-journey.ts", "test/helpers/staff-fresh-inflow.ts", "test/integration/surface-data-binding.test.ts", "test/postgres/owner-clicks-distribution.test.ts", "test/postgres/owner-clicks-purchase.test.ts", "test/postgres/owner-clicks-sale.test.ts", "test/unit/inventory-valuation.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/frozen-cost-book.ts", "name": "readFrozenCostBook"}, {"path": "packages/postgres-provider/src/document-stock-cost.ts", "name": "frozenCostBook"}]}
```
