# SUPPLIER-RETURN-1 — Send received goods back to the supplier before they are billed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

Base `packet/BATCH-253` `3fe4ec9f6` with `claude/older-controls-254` `a970f63e3` joined.

## What exists, what was missing, what this builds

- Exists: a goods receipt with corrections and a whole reversal (`purchasing/workspace.ts`), received quantity rebuilt from stock movements (`received-quantity-projection.ts`), a supplier bill for what is received and not yet billed (`payables-capability-executor.ts`).
- Missing: goods sent back. A correction says "we never received it", needs only the right to receive, and may fall below what was billed.
- Built: the supplier return, a new kind of goods receipt with its own stock posting role, operation and right, and a "Return to supplier" form on the purchase order. It reuses the receipt document, so received, stock value and the bill follow with no second engine.
- Follow-ups: credit for billed goods (needs the reserved variance role); returns where stock is kept in the books (needs partial use of a receipt's clearing amount); returns from an owner-built receiving document; undoing a return other than by receiving again; returns on a closed order (reopen it first); the older correction can still go below billed.

## Claims

- Parts sent back add up to the cent: a part takes the cents due for everything back so far, less the cents already back.
- A return's line is stored as a minus, as a correction's is, so every list, report, total and assistant sum counts it as goods out.
- A return that would leave a product without a value says so before it is confirmed, with both figures. It is not refused.
- At most what the receipt line still holds, and never more than is on hand, goes back.
- The goods leave at the cost their receipt line recorded; a different stated cost is refused.
- Billable is received less returned less billed. A return that would go below what live bills claim is refused: "The supplier has already billed these goods. Only goods that are received and not yet billed can be sent back." A bill and a return at the same moment cannot take the same goods (both lock the order).
- A retry posts once. The rebuild and the stock reconciliation agree with returns in them.
- Only the new right sends goods back; the right to receive does not. Nobody holds it by default: a role with every permission does not receive it, the owner seat does (it names every permission), and the owner can name it on a role.
- A company that keeps stock in the books is told a return is not possible there yet; nothing changes.
- Releases written before this one still compile and receive as before.

## Owner may change

- Goods received and not yet billed go back at that receipt line's frozen cost.
- Billed goods are refused; nothing here needs the price-difference (variance) account.

## Decisions

- Right: `goods_receipt_return`, on its own explicit-only capability `northstar.returns:capability.supplier_return` (a neutral name, so no migration names a module). Marking it "given by name only" would have raised the oldest server able to read the shipped release to rung 141.
- Migration `0233_supplier_return_grant.sql` (number given by round 254): one row that keeps the right out of "all" roles. The runner accepts only consecutive numbers, so THIS BRANCH ALONE DOES NOT INSTALL until 0231 to 0235 are joined; in the lane five empty, uncommitted placeholder files stood in for them. No reader rung.
- After a return the order line is open to receive again.
- Moved pins, each only because the release gained one operation: operation and permission counts, two booking chain digests, the stock issue root, page goldens. One plain-edit count fell by one (a receipt's kind now guards an operation), which is stricter.
- Outside the topic: one line each in five lists of capability factories; shards 203 and 204 for the two test files (provisional).

## Review round 1 (ACCEPT; three fixes ruled in FIX-252)

1. Cents. The value replay rounded each part alone. It now follows RETURN-PART-1's rule (`stock_part_minor`, and `putBack` in `document-stock-cost.ts`). That packet is not in this base, so its function could not be called: the same rule sits in the one shared replay, for movements with no stored cost, corrections and reversals included. 3 at 3.3333 back one at a time: 3.33, 3.34, 3.33, 0.00 left; beside 5 at 4: 20.00.
   **Returns already stored:** nothing is rewritten. A receipt's return has no stored cost; it is worked out each time it is read, so an old split return reads right from now on. A slip that already took the last cents under the old rounding keeps its stored cost, and that product can read "Unstated".
2. Value lost. The review of Return to supplier, and the confirmation on a drafted return's own page, say: "... these goods leave at CAD 64.00, the cost they were received at, while the stock on hand is valued at CAD 48.00. After this return the value of this item can no longer be stated ...". Worked out by the value page's own replay, under the person's own rights; someone who may not read values is told that it could not be checked.
3. Minus. The person types 3; the review binds -3. A line written as a plus is refused at the post. A return posted by an earlier build of this branch holds a plus and fails the received-quantity check: reset that development database.

Listed, not fixed: the billed limit is per order line (note 4); a bill fully credited still counts as billed (5); a correction can take received below billed (6); "never more than on hand" holds while negative stock is refused (7); the closed-order sentence does not name a return (8); the bill's price list shows a return as one more row (9); single-unit items sent back were not examined; the assistant's own confirmation card does not carry the value warning; the warning is not worked out again between review and confirm.

## Controls

`test/evidence/SUPPLIER-RETURN-1.expected-red.json`, twelve. New, run red and restored: `supplier-return-last-cent`, `supplier-return-last-cent-unit`, `supplier-return-counted-as-goods-in`, `supplier-return-unstated-untold`, `supplier-return-draft-unstated-untold`; re-pointed and run too: `supplier-return-rebuild-leg-dropped`. Not run again (their lines did not change; the grant row's file has a new number): `supplier-return-billed-floor-dropped`, `supplier-return-line-floor-dropped`, `supplier-return-own-cost`, `supplier-return-by-receive-right`, `supplier-return-implied-by-all`, `supplier-return-grant-row-implied`.

## Gates

Node 22.22.2, sandbox PostgreSQL 16, on the joined tree.

- Typecheck, ESLint and Prettier on touched files, `regen-shared.mjs --check`, release check, expected-red validate (5,092 entries): clean. The fresh-tenant schema snapshot, regenerated, is unchanged.
- `supplier-return.test.ts` 11 of 11 (two through the real page over HTTP) and `supplier-return-cents.test.ts` 1 of 1. Other PostgreSQL files, all green: order-pages 1, inventory-valuation 3, payables 7, receiving-authorization 7, inventory-posting 19, inventory-reconciliation 26, its shipments 6, inventory-storage 6, stock-books-receive 23, unit-stock-costs 10, document-stock-issue 13, bill-receipt-balance 1, bill-receipt-retirement 1, expected-receipts 1, purchase-order-ending 2, tasks-survive-today 17, task-journal-labour 1, fixed-assets-product 19, staff-owner-seat-boundaries 2, staff-owner-seat-journey 1, composed-application-verification 19, composed-application-relation-install 2; migrations 10 and trust-substrate 3 on a C.UTF-8 cluster.
- Unit core 3,087, walkthroughs 482, integration 472 (2 skipped), compiler 236 (1 skipped), agent 109: 0 failed. One unit test needs a committed tree and was run again after the commit (5 of 5).
- Architecture: 397 of 404. One was real and is fixed (the review named module queries; run again, green). Six cannot pass here: they need a real Docker, or a user that is not root.
- Not verified: hosted CI; the browser suites; production build; the published-role screen; the wording of the notice seen in a real browser.

## Test it yourself

1. As the owner, open Purchasing, Purchase orders, and a released order. Receive 10 of a line.
2. Under Connected receipts choose Select on that receipt, then Return to supplier. Enter 3 and a reason, review and confirm. The order shows 7 received and 3 open.
3. Under Receipt lines, the return shows -3.
4. Choose Bill. The bill is for 7. Try to send 1 more back: it is refused because the supplier has billed it.
5. Sign in as someone without the right: the button is not there.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SUPPLIER-RETURN-1", "base": "a970f63e3ff8cfeed98984dc830af63d17d9bdf6", "head": "b7988cf073c0a376ebe4eef5ffd4cf2e1c61dcbf", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/erp-capabilities.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled/88ac34ef4f98625aead20f7b0858287b5f8630b35c949f9f5834ae5f092590c5.json", "apps/web/release/app.compiled/index.json", "apps/web/release/current-policy-bindings.json", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0233_supplier_return_grant.sql", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/canonical-model/src/capability-engine-grants.ts", "packages/canonical-model/src/capability-inserts.ts", "packages/compiler/src/conformance.ts", "packages/domain/src/app/capability-children.ts", "packages/domain/src/inventory/definition.ts", "packages/domain/src/purchasing/definition.ts", "packages/domain/src/purchasing/workspace.ts", "packages/postgres-provider/src/bank-completion-review.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/current-policy.ts", "packages/postgres-provider/src/goods-receipt.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-reconciliation-service.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/received-quantity-projection.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "packages/postgres-provider/src/stock-setup-review.ts", "packages/postgres-provider/src/supplier-return-review.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/compiler/g2-module-conformance.test.ts", "test/compiler/reversibility-census.test.ts", "test/evidence/SUPPLIER-RETURN-1.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/composed-application-suite.ts", "test/helpers/customization-fixture.ts", "test/helpers/generate-fresh-tenant-full-replay-schema.ts", "test/helpers/stock-books-fixture.ts", "test/helpers/verified-fixture-release.ts", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/supplier-return-cents.test.ts", "test/postgres/supplier-return.test.ts", "test/unit/combined-business-compose.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/inventory-valuation.test.ts", "test/unit/purchasing-definition.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/goods-receipt.ts", "name": "billedOnOrderLine"}, {"path": "packages/postgres-provider/src/receiving-capability-executor.ts", "name": "supplierReturnAction"}, {"path": "packages/postgres-provider/src/received-quantity-projection.ts", "name": "returnRoles"}, {"path": "packages/postgres-provider/src/supplier-return-review.ts", "name": "supplierReturnReview"}, {"path": "packages/postgres-provider/src/inventory-valuation-read-model.ts", "name": "unstatedByReturn"}]}
```
