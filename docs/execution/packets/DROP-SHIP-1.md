# DROP-SHIP-1 — The supplier delivers straight to the customer: cost and delivery in one confirmed act

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/DROP-SHIP-1` from `packet/BATCH-270` b07ff7aaa. Critical: stock, cost, books. Migration 0311 and reader 229 (0304 and 227 on its branch), both provisional. No new role, permission, ledger role, account or tax rule.

## What it does
A choice on "Order what its lines are short of", for a company's own order type (a wholesaler's order, a repair whose part goes to the site). A customer's line gets "Supplier delivers it"; the purchase order gets "Deliver to", filled from a field the owner names.
- **Ordering:** "Order for delivery to the customer" fills an order with those lines and the address. One such order serves one customer's record and has no shelf lines. Such a line is never held, never offered by Take and never covered by the shelf.
- **The act** is the arrival's own "Receive stock". Its review runs everything, undoes it, and shows both halves. Its yes books: goods in at the arrival's cost, a slip on the customer's record at the same place and moment, and that slip taken at exactly the arrival's cents. All of it, or nothing.
- **The undo** is the arrival's own "Goods go back", for the whole delivery: slip put back, goods sent back, one commit.
- **A customer's return** is the slip's Put back, as before: goods come to our shelf at their cost.

Worked example, run on PostgreSQL, with 5 of the same item on the shelf at 50.00:
| After | Shelf | Stock | To be billed by suppliers | Cost of sales |
|---|---|---|---|---|
| 5 to the shelf | 5 | 250.00 | 250.00 | 0.00 |
| 1 of 2 delivered at 80.00 (1 to bill, 120.00) | 5 | 250.00 | 330.00 | 80.00 |
| the other one | 5 | 250.00 | 410.00 | 160.00 |
| taken back, then delivered again | 5 | 250.00 | 330.00, then 410.00 | 80.00, then 160.00 |
| the supplier's bill of 80.00 | 5 | 250.00 | 330.00 | 160.00 |
| both billed at 120.00: 240.00, profit 80.00 | 5 | 250.00 | 330.00 | 160.00 |
| 1 for another record, at a closed stage | 5 | 250.00 | 410.00 | 240.00 |
| the customer brings 1 of 2 back | 6 | 330.00 | 410.00 | 160.00 |
The database's own comparison of goods, costs and books finds no difference at the end.

**A cost added later** goes with the goods it was paid for. 5 on the shelf at 50.00, 1 delivered at 80.00 (the order said 75.00, the bill 80.00): 12.00 of freight for the delivery leaves the shelf at 250.00 and the record costs 92.00; taken back, 80.00 again. 12.00 for the shelf goods makes the shelf 262.00 and the record stays at 80.00; it can still be undone after the next delivery. 2 delivered, 1 brought back, then 24.00: shelf 342.00, record 92.00. What comes back after the freight comes at 80.00; the freight stays spent, as for any goods (FREIGHT-COST-1).

## Review round 1 (REVISE), answered; round 2: ACCEPT at 271178e58
- **B1, money:** `stock_cost_trace` and `stock_left_with` restated in 0311 from their last texts (0261, 0299), with the amounts above and three controls.
- **B2, RULE J:** the order's page says "over" of such a line only where the receipt refuses it, a cancelled or archived record; tested on a closed and a cancelled one.
- **Smaller:** who may not take is told no figure; the same press twice at one moment gets the first one's answer; two people add to one order (the order's row is locked before the line, ADR-0094 point 9); put-back and send-back of an undo never share an instant; `direct` is a required field of a line's position, which found one caller without it (`line-account-read.ts`).

## Claims, each with a test
1. Every figure above; the same press twice does it once; reading the review does nothing (`direct-delivery-money`).
2. The delivered goods leave at the arrival's cents, not at the average; the database compares them again and refuses any other cost (0311, `stock_ship_relief`).
3. Refused in words, nothing written: more than the line needs, a cancelled record, a second record or a shelf line on the order, a mark changed while an order brings the line, an undo of a part, an undo once either side is billed (`direct-delivery-doors`, `-money`).
4. Whoever may receive but not take delivers nothing and is told no name. A yes without its second half is no yes. Two people at once: one delivery.
5. By clicking: order, receive, bill exactly the one delivered, take it back (`direct-delivery-clicks`).
6. Without the choice nothing changes: `company-rule-pins.json` did not move. In the signed-in Builder it is closed until a deployment opens `directDelivery` by name.

## Decisions
1. An extension of PART-FOR-JOB-1, no new change kind. The unmerged October branch `packet/DROP-SHIP` (built-in orders, off the ledger, no cost) was read for its cases; no code taken.
2. Both halves run through their own operations, so each keeps its right, review, receipt and checks. The right to receive, to prepare a slip and to take is asked of the person; the undo asks put back and send back.
3. One EXECUTE for the runtime login, on `platform.delivery_undo_hold`: it takes locks before the entry plan, says which side is billed, and gives no right (as `ledger_plan_entries`, 0272).
4. `platform.stock_books_claims` has one claim for each stock posting, no longer one for each transaction. The ledger still refuses a second entry that no plan covers.
5. RULE J: "over" is read only from a move marked as cancelling, or an archived record. A last stage without a mark refuses nothing (tested: a closed job gets what was ordered). An order counts as live while its form is open for changes or at the stages its owner counts as On order.
6. Speed: the reading of stock settlements (`item-flow.ts`) is kept with its frozen release; it was read again at every write of any record. Same result.

## Listed
- Stays out: built-in order screens; items followed by lot or serial number (refused in words); one order line for several customers' lines; printing or sending the order; carriage; a supplier's bill at another price (reserved for the owner).
- For a part of a delivery: put it back on the slip first, then it goes back from the shelf.
- Whether a sale counts on the record's own page is the invoice's existing choice; the invoice this form drafts has none, so the profit of 80.00 stands in the books.
- The older "closed" word for an order in PART-FOR-JOB-1 (`endedStatesOf`) and where goods are held on arrival (`lineStockArrivals`) still read "no move leads on". Not changed here: other lanes' ground.
- For the join, SQL: 0311 restates `ledger_entry_planned` (0273), `staff_part_waits` (0303), `stock_cost_trace` (0261) and `stock_left_with` (0299), and renames 0299's `stock_ship_relief` to `stock_ship_relief_average`. Take the then-last texts and add only this packet's arms.
- For the join, WAITING-STOCK-1: leave goods for such a line, and the put-back of an undo, out of what an arrival frees for a waiting line, or every delivery is refused while somebody waits. Every new caller of `lineStockPosition` (TAKEN-LINE-1, SHOP-STOCK-1, MADE-PLAN-1) must pass `direct`. Reader 227 is also taken by MADE-PLAN-1.
- An owner who lets Take work only at named stages gets that same answer for a delivery at another stage; the order's page does not say so beforehand.

## Gates
In the sandbox, Node 22.22.2, PostgreSQL 16: typecheck, production build, eslint, prettier, `check:schema` (304 migrations), `check:boundaries`, `check:app-release`, `regen-shared --check`, `pack-postgres-shards --check`, the static check of all 7,225 controls: clean. The schema snapshot also takes in earlier migrations of the batch that it did not hold yet.
- **New, on PostgreSQL:** `direct-delivery-money` 1, `-doors` 11, `-freight` 4, `-clicks` 1 (Chromium); unit `direct-delivery` 10. All pass.
- **Around it, 61 PostgreSQL files, all pass:** `part-for-record-*` 10 files, `stock-cost-*` 6, `line-stock*` 5, `mirror-undo*` 4, `step-posting*` 5, `document-stock-*` 5, `document-send-back`, `supplier-credit*` 3, `bill-taken*` 3, `count-books*` 2, `put-back-*` 2, `merge-*` 2, `returned-unit-*` 2, `staff-open-*` 2, `owner-clicks-*` 2, `ledger-entry-plans`, `stock-books-receive`, `migrations`, `role-choices-stock`, `unit-stock-books`, `three-in-one-goods-back`, `inventory-reconciliation-shipments`. `part-for-record-approved` and `-rollback` ran before round 2, the others on it.
- **All unit files:** about 5,800 pass. Red here and on the base alike: `customization-ai-draft-slice2` (tool schema), `fixed-asset-depreciation` (0299's mirror), `merge-points-at` (`changeHistories`), `learn-tour`, `steps-that-stay`; in the last two what is this packet's is listed. One walkthrough timed out under load and passes alone.
- **Architecture:** all pass but six that are red on the base alike: they need a real Docker or a user who is not root.
- **Controls:** all 20 of this packet and the 17 older ones that followed their functions (0261, 0273, 0299, 0303) or text are red and restored through `check-expected-red --run`.
- **Not verified:** no GitHub run; `check:reachability` and `check:language-coverage` need a full run's token; a narrow screen and a screen reader; the act beside another lane's new holds.

## Test it yourself
1. In Customize, on your order type that orders what its lines are short of: tick delivery by the supplier and name the address field. Publish.
2. On an order, tick "Supplier delivers it" on a line of 2, open it, press "Order for delivery to the customer", save with 80.00 each and open the purchase order.
3. Enter an arrival of 1 and press "Receive stock". Read both halves, confirm. Stock is as before; the order says 1 delivered, 1 to order; "Bill what was taken" bills 1.
4. On the arrival press "Send goods back", confirm the draft, then its own "Send goods back": both sides are open again.
5. Or run (about 4 min): `node --import tsx --test test/postgres/direct-delivery-money.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "DROP-SHIP-1", "base": "b07ff7aaaaa54553c9973ec4a59f6859f9876520", "head": "99ef0ca8c6bd4572ee19cbbfc55ea211a8f80d83", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/staff-open-kinds.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/document-editor.ts", "apps/web/src/line-position.ts", "apps/web/src/ordered-for.ts", "apps/web/src/plain-refusals.ts", "db/migrations/0304_direct_delivery.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/item-flow.ts", "packages/canonical-model/src/line-stock.ts", "packages/canonical-model/src/ordered-for.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/line-stock.ts", "packages/customization/src/line-stock.ts", "packages/customization/src/ordered-on-words.ts", "packages/customization/src/patch.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/change-title.ts", "packages/postgres-provider/src/direct-delivery.ts", "packages/postgres-provider/src/document-stock-cost-inputs.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/line-account-read.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-guard.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/line-stock-owed.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/ordered-for-facts.ts", "packages/postgres-provider/src/ordered-for-read.ts", "packages/postgres-provider/src/record-facts.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/runtime/src/opened-record-run.ts", "packages/runtime/src/paired-press.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/APPROVE-BY-AMOUNT-1.expected-red.json", "test/evidence/BATCH-268.expected-red.json", "test/evidence/CLOCK-FIX-1.expected-red.json", "test/evidence/COUNT-BOOKS-1.expected-red.json", "test/evidence/DROP-SHIP-1.expected-red.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/GREEN-TAG-1.expected-red.json", "test/evidence/LEDGER-ENTRIES-1.expected-red.json", "test/evidence/LINK-DAYS-1.expected-red.json", "test/evidence/PREPAID-SPREAD-1.expected-red.json", "test/evidence/ROLE-CHOICES-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/DROP-SHIP-1.json", "test/helpers/direct-delivery-designs.ts", "test/helpers/direct-delivery-world.ts", "test/helpers/part-for-record-designs.ts", "test/helpers/part-for-record-world.ts", "test/helpers/reachability-producers.ts", "test/helpers/staff-kind-fields.json", "test/postgres/direct-delivery-clicks.test.ts", "test/postgres/direct-delivery-doors.test.ts", "test/postgres/direct-delivery-freight.test.ts", "test/postgres/direct-delivery-money.test.ts", "test/unit/direct-delivery.test.ts", "test/unit/learn-tour.test.ts", "test/unit/line-account.test.ts", "test/unit/line-host.test.ts", "test/unit/line-stock-customize.test.ts", "test/unit/line-stock-part-returns.test.ts", "test/unit/steps-that-stay.test.ts", "test/unit/take-quantity.test.ts"], "symbols": [{"path": "packages/canonical-model/src/line-stock.ts", "name": "hasLineStockDirect"}, {"path": "packages/runtime/src/paired-press.ts", "name": "otherHalves"}, {"path": "packages/runtime/src/paired-press.ts", "name": "pairedReview"}, {"path": "packages/runtime/src/paired-press.ts", "name": "pressedAsRead"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "directBounds"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "readDelivery"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "readPairedPress"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "openPairedPress"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "markKept"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "lockDirectOrder"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "directOrderMixed"}, {"path": "packages/postgres-provider/src/direct-delivery.ts", "name": "cancelledStates"}, {"path": "packages/postgres-provider/src/document-stock-cost-inputs.ts", "name": "afterItsArrival"}]}
```
