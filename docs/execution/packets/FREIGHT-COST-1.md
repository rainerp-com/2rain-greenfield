# FREIGHT-COST-1 — Freight and other costs of getting goods in become part of what the items cost

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `packet/BATCH-258` 18f22d472, then `packet/MERGE-RECORDS-1` aa70a1738 (BUILT), both merged. Tier Critical. Provisional: migration `0257_stock_cost_additions` (0257 was foreseen; the loader refuses a gap after 0255), operation reader 170. No workflow dispatched, no dependency, no grant to any role.

## Review round 1 (REVISE at b32daef54)
1. **A charge is its journal line.** Red first: 40.00 meant for job B came off job A. Page, plan, database and undo now name the line; the choice, the review and the undo say which record it was for, or "a record not shown to you".
2. **No cost before its day.** Red first: a take dated before the freight went through and carried it. Whatever leaves (take, sale, return to the supplier, merge) before the day of a cost it would carry is refused with the way out, naming the bill if the person may read it.
3. **Goods sent back** never leave a cost on no stock, in either order: added later, the rest is gone with the goods; added first, the return is refused with the way out, followed to its end in a test.
4. **A merged part:** a later cost follows the goods into the part that stayed, along chains and after goods came back. A part that carries a cost can be merged; its cents go along.
5. **Who reads costs:** the rule of COST-HIDDEN-1 (every read behind "Inventory value", in one same company or in all), asked in the database for every figure here. Without it the undo page names the bill's amount only.
6. **Joined:** the shared functions are restated from their last live bodies (a unit test lists every line that is gone); the claims view is 0251's plus one arm.

**Found while building this, not in the review:** an undo dated on the cost's own day left stock below zero between a take and its return (now dated when the goods were back); an undo after goods went back could leave the rest worth less than nothing (refused); voiding an arrival could leave another arrival's cost on no goods (refused).

## Start
- **Exists:** stored cost facts per movement, replayed as one moving-average pool per company, item and currency (`inventory-valuation.ts`, `document-stock-cost.ts`, `stock_ship_relief`); a replay that spreads a late charge (`replayInventoryValue(landedCharges)`), used only to estimate built-in bills; one journal writer with a claim for the stock accounts; the check of the stock books (`stock_books_reconcile`); supplier bills built in Customize that post to an expense account.
- **Missing:** in a company with stock in the books a receipt kept its posted cost for ever. Nothing moved a posted freight amount into stock, and nothing undid it.
- **Slice:** two confirmed acts on the page of a supplier bill an owner built, "Add cost to stock" and "Undo cost added to stock". One change kind, `declareStockCosts`; a tick box in "New supplier bills and payments" writes it, the generic Customize form offers it for a bill type already live, and the AI drafter drafts it. The goods come from any owner-built or built-in receipt.
- **Why the bill's page:** the company page already shows its limit of 24 tasks; no limit was raised. No existing change kind declares an act on a bill, so one was added.

## Claims
1. **One method.** An added cost is a value-only fact at the end of the item's book. What is left of each cent is traced with the moving average every take and return already follows. No stored movement changes.
2. **The journal.** Debit inventory asset (still here), debit cost of sales (gone; on the record a take was made for, when its action counts costs there), credit the account the bill charged. No new account, role or clearing balance.
3. **To the cent.** By value, by quantity (one unit only) or typed. The spare cent goes to the earlier line. The page shows each line's share, old and new cost per unit, and what goes to stock and to cost of sales. If anything moved since, the person must review again.
4. **The date** is the bill's day, or the day of the goods if they came later, also for goods that left later. Refused in words when that month is closed.
5. **Undo** is the exact mirror, once, back on the line it came from: on the same day, or on the day the goods that took a part were back. It waits while such goods are still out.
6. **Kept in order:** a bill whose cost is in stock is not voided first; an arrival that carries a cost is not taken back first.
7. **Refused in words** (the refusal page now looks like its neighbours and has a way back): more than is left of the charge, a bill with sales tax, goods costed in another currency, mixed units by quantity, a movement not in the books yet, a void or draft bill, no cost of sales account chosen.
8. **Who:** two rights given by name only. No role with all rights gets them; the owner holds them. Goods whose cost a person may not read are neither offered nor accepted, and the value page tells such a person nothing of the added cost.
9. **Old designs keep their bytes** and their answers: with no added cost each wrapped read returns what it returned before.

## Proof
- `stock-cost-additions`: own arithmetic (10 in at 8.00, 4 gone, 12.00 freight: 7.20 stays, 4.80 gone), three splits, refusals, undo, closed month, two jobs on one account, the day of a cost.
- `stock-cost-random`: 110 random steps over six days: receive, sell, give back, send back to the supplier, void an arrival or a bill, freight, second freight, undo, costs in thirds, against an independent model (`stock-cost-model.ts`). After every step: the stock account on EVERY day (never below zero), clearing, payable, expense, cost of sales, trial balance, and each refusal where the model says so.
- `stock-cost-back` (new): goods sent back in both orders, voids, merges along a chain, and one person against this packet and the page "Inventory value", read by read and split over two companies.
- `stock-cost-races`: two connections: two people add one bill, a take beside a cost, a void beside a cost in both orders, two undos; who may read; the check of the books names a wrong cent; 10,000 takes are planned in 0.2 s.
- `stock-issue-cost-object` (extended): the late cost of a part counts on the job it was taken for.
- `owner-clicks-carriage`: an ordinary owner from a blank company: four designs, two arrivals, a sale, two freight bills, split, undo, refusals, value page and trial balance; then the database refuses a person without the right, and an act without its confirmation.

## Gates
Node 22.22.2, PostgreSQL 16 in the sandbox. Counts are tests passed.
- **New:** `stock-cost-additions` 6 of 6, `stock-cost-races` 14 of 14, `stock-cost-random` 1 of 1 (90 steps), `stock-issue-cost-object` 11 of 11, `owner-clicks-carriage` 1 of 1 (525 s).
- **Existing, touching what was wrapped:** `application-grants`, `stock-books-receive`, `document-stock-valued`, `stock-ledger-gates`, `engine-grants-explicit`, `document-stock-part-return-rule`, `document-stock-part-return-books`, `supplier-return`, `bill-receipt-retirement`, `unit-stock-books`, `unit-stock-costs`, `stock-account-setup`, `supplier-return-cents`, `stock-tracking-documents`, `inventory-valuation`, `document-stock-issue`, `builder-line-billing`, `inventory-reconciliation-shipments`, `posting-rule-mirror-guards`, `staff-supplier-settlement`: all pass. The last one was red first: the bill form without the new box was refused. Fixed.
- **`migrations`** 7 of 10 here: this machine sorts two older functions (`attest_booking_approval`) differently from the committed snapshot. With a snapshot in its own order 10 of 10. The committed order is kept.
- **Unit, compiler, agent and web:** the 168 files that name a changed file, all pass; `surface-data-binding` 172 of 172. `compile-perf-combined` ran out of time beside other runs; alone it passes, as fast as on the base (165 s, 164 s).
- **Architecture:** all files, 403 pass; 6 red only because of the sandbox: four matrix tests need a real `docker ps`, two lease tests fail for root.
- Typecheck, production build, eslint, prettier, `regen-shared --check`, boundaries, language coverage, app release check, expected-red validate: clean.

## Controls
`test/evidence/FREIGHT-COST-1.expected-red.json`, all 27 run red and restored: `late-cost-` goods-gone, return-brings-back, spare-cent, once, typed-total, closed-month, undo-closed-month, undo-after-leaving, bill-in-use, relief-carries, books-lock, item-lock, review-stands, arrival-kept, tax-refused, other-currency, readers-only, value-withheld, check-names, on-its-record, by-name-only, by-name-compiled, right-asked, units-differ, not-booked, own-bills-only, approver-reads. Four of ORDER-SHIPMENT-BOOKS-1 (`ship-books-line-order`, `-half-up`, `-final-cent`, `-quantity`) now name 0248, where `stock_ship_relief` lives. "Nothing is posted before an added cost" has no control: the stock kernel refuses it earlier, the new guard is a second lock.

## Owner may change
- **Closed month:** refused today; reopen the month or date the bill in an open one. Recommended: keep. The other choice is the first open day.
- **Sales tax on the freight bill:** refused today. Whether tax belongs in the cost is for the accountant; tax that is claimed back should not.
- **Who may add and undo:** only people named. Recommended: whoever does the books.
- **Goods that come back** keep the cost they left at; freight already sent to cost of sales stays there. Recommended: keep.

## Not verified
Full CI and the browser spec suites on GitHub. A narrow screen and a screen reader on the new table. A page with more than 100 arrivals by clicking. The journey with a second person who lacks the right (the journey asks the database as such a person; nobody clicks as one). The four controls of ORDER-SHIPMENT-BOOKS-1 and one of UI-GAPS-1 whose text moved were run red and restored here; the other old controls were only validated.

## Test it yourself
1. Customize, "New supplier bills and payments": name the bill, tick "Costs on these bills, such as freight or duty, can be added to the goods in stock", save, send for review, approve.
2. Receive goods and sell a part of them. Issue the carrier's bill.
3. On the bill press **Add cost to stock**. Tick the goods, type the amount, choose how to spread it, press **Review**.
4. Read the table: each line's share, its old and new cost per unit, what is still here and what is gone. Confirm.
5. Open **Inventory value** and the trial balance: both went up by the same cents, and the expense account is empty again.
6. On the bill press **Undo cost added to stock**: everything is as before. Sell some more first, and the page says why it cannot be undone.

## Follow-ups
- A freight line on the goods bill itself: every line of that owner-built type must name a delivery today.
- A bill type already live gets the act through the generic Customize form or the AI drafter, not from the staff Builder, which cannot send a change that stores nothing new.
- Built-in vendor bills; companies without stock in the books; more than the last 100 arrivals on the page; more than 200 lines per cost.

## Join notes
- Wrapped, body unchanged under `*_movements`: `inventory_book_history`, `inventory_value_costs`, `stock_books_reconcile`. Restated from their last live bodies (0248, 0255): `stock_ship_relief`, `stock_book_merge`, `stock_books_send_back`; the claims view of 0251 plus one arm. Whoever restates one of these later must keep the added cents.
- **BATCH-258 took 0254 for UNIT-EXCHANGE-1 after this merge** (13dcdae1c, not merged here: it collides with MERGE-RECORDS-1's 0254 and 0255, the integrator's to number). It restates none of this packet's functions. This migration stays the last of the three.
- MERGE-RECORDS-1 is merged at ff0aeec32; its record said BUILT at aa70a1738 and now says its last gates are running. Only its later commits are open.
- **COST-HIDDEN-1:** its code is not in this branch. In a scratch merge of 9caf7c93f its own answer and this packet's were compared for one person in 12 role setups (each of the eight reads missing, one company, two companies): the same in all. `stock_cost_right` finds the query as `item-costs.ts` does.
- `supplier-credit-value-below-nothing` and four ORDER-SHIPMENT-BOOKS-1 controls now name 0256.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "FREIGHT-COST-1", "base": "287962af9fa556bcaec1d07b8437582ba2bd9755", "head": "bb4dabe1f43781ae0294b5b0c4342e65c7a13582", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0257_stock_cost_additions.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/audits/AI-COVERAGE.md", "docs/execution/packets/FREIGHT-COST-1.md", "package.json", "packages/canonical-model/src/capability-inserts.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/stock-cost.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/projections.ts", "packages/customization/src/apply/declare-stock-costs.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/change-kinds/declare-stock-costs.ts", "packages/customization/src/change-kinds/index.ts", "packages/customization/src/change-member.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/stock-cost-words.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/document-stock-cost-inputs.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/frozen-cost-book.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/stock-cost-review.ts", "packages/postgres-provider/src/stock-setup-review.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/agent/build-eval-cases.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json", "test/evidence/UI-GAPS-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/FREIGHT-COST-1.json", "test/helpers/inventory-value-reader.ts", "test/helpers/owner-clicks-carriage.ts", "test/helpers/part-return-world.ts", "test/helpers/reachability-producers.ts", "test/helpers/stock-cost-model.ts", "test/helpers/stock-cost-world.ts", "test/postgres/owner-clicks-approval-form.test.ts", "test/postgres/owner-clicks-carriage.test.ts", "test/postgres/stock-cost-additions.test.ts", "test/postgres/stock-cost-races.test.ts", "test/postgres/stock-cost-random.test.ts", "test/postgres/stock-issue-cost-object.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/declare-stock-costs-customize.test.ts"], "symbols": []}
```
