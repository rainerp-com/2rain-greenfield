# SUPPLIER-RETURN-1 — Send received goods back to the supplier before they are billed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full

Base `packet/BATCH-251L` `cacd284d7` with `packet/OWNER-DISTRIBUTION-1` joined (`953185015`); its migration 0219 became 0223 in that join.

## What exists, what was missing, what this builds

- Exists: a goods receipt with corrections and a whole reversal (`purchasing/workspace.ts`), received quantity rebuilt from stock movements (`received-quantity-projection.ts`), a supplier bill for what is received and not yet billed (`payables-capability-executor.ts`).
- Missing: goods sent back. A correction says "we never received it", needs only the right to receive, and may fall below what was billed.
- Built: the supplier return, a new kind of goods receipt with its own stock posting role, operation and right, and a "Return to supplier" form on the purchase order. It reuses the receipt document, so received, stock value and the bill follow with no second engine.
- Follow-ups: credit for billed goods (needs the reserved variance role); returns where stock is kept in the books (needs partial use of a receipt's clearing amount); returns from an owner-built receiving document; undoing a return other than by receiving again; returns on a closed order (reopen it first); the older correction can still go below billed.

## Claims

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
- Migration `0224_supplier_return_grant.sql`: one row that keeps the right out of "all" roles. 0226 was asked for; the runner accepts only consecutive numbers, so 0224 is provisional. No reader rung.
- The return line states a positive quantity; the movement is negative. A report that adds up receipt lines must subtract returns.
- After a return the order line is open to receive again.
- Moved pins, each only because the release gained one operation: operation and permission counts, two booking chain digests, the stock issue root, page goldens. One plain-edit count fell by one (a receipt's kind now guards an operation), which is stricter.
- Outside the topic: one line each in five lists of capability factories; `owner-clicks-sale.test.ts` moved to shard 189 by the packing tool, over budget since the join.

## Controls

`test/evidence/SUPPLIER-RETURN-1.expected-red.json`, all seven run red and restored in the lane: `supplier-return-billed-floor-dropped`, `supplier-return-line-floor-dropped`, `supplier-return-own-cost`, `supplier-return-by-receive-right`, `supplier-return-implied-by-all`, `supplier-return-grant-row-implied`, `supplier-return-rebuild-leg-dropped`.

## Gates

Run in the lane on Node 22.22.2 and the sandbox's PostgreSQL 16, against the final release unless said.

- Typecheck, ESLint and Prettier on touched files, `regen-shared.mjs --check`: clean.
- `supplier-return.test.ts`: 9 of 9. Other PostgreSQL files, all green: payables 7, receiving-authorization 7, inventory-posting 19, inventory-reconciliation 26, inventory-valuation 3, inventory-storage 6, stock-books-receive 23, bill-receipt-balance 1, bill-receipt-retirement 1, expected-receipts 1, purchase-order-ending 2, document-numbering 15, acct-doc-baseline 6, staff-owner-seat-boundaries 2, staff-owner-seat-journey 1, composed-application-verification 19, composed-application-relation-install 2.
- Unit core 2,941, walkthroughs 482, compiler 235, integration 466, agent 109: green. One walkthrough count was corrected after its run and that file rerun (6 of 6).
- Red here and red the same way on the untouched base: six architecture tests that need Docker (395 pass), and migrations 3, trust-substrate 2, module-storage-transition 2, which compare the schema snapshot. Regenerated here, that snapshot differs only in the order of two same-named functions. These three ran before the final rename, which changes no table.
- The form was driven once in Chromium by a throwaway script: 10 received, 3 sent back, 7 left, 3 open; a person without the right has no button. No committed browser test.
- Not verified: hosted CI; production build; the real published-role screen where the owner names the right (the stored row and the demo roles are tested); the browser suites.

## Test it yourself

1. As the owner, open Purchasing, Purchase orders, and a released order. Receive 10 of a line.
2. Under Connected receipts choose Select on that receipt, then Return to supplier. Enter 3 and a reason, review and confirm. The order shows 7 received and 3 open.
3. Choose Bill. The bill is for 7. Try to send 1 more back: it is refused because the supplier has billed it.
4. Sign in as someone without the right: the button is not there.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SUPPLIER-RETURN-1", "base": "9531850152dc76d1d312325ea84b5484a3de92a4", "head": "17fc3d65df7b2361700eb41413283ff3ec1e7b81", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/erp-capabilities.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled/baba8b298b614bedb3be0b084e827d43a284e7e4d09d2e39098a8da18eee785d.json", "apps/web/release/app.compiled/index.json", "apps/web/release/current-policy-bindings.json", "db/migrations/0224_supplier_return_grant.sql", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/audits/AI-COVERAGE.md", "docs/execution/packets/OWNER-DISTRIBUTION-1.md", "package.json", "packages/canonical-model/src/capability-engine-grants.ts", "packages/canonical-model/src/capability-inserts.ts", "packages/compiler/src/conformance.ts", "packages/domain/src/app/capability-children.ts", "packages/domain/src/inventory/definition.ts", "packages/domain/src/purchasing/definition.ts", "packages/domain/src/purchasing/workspace.ts", "packages/postgres-provider/src/current-policy.ts", "packages/postgres-provider/src/goods-receipt.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-reconciliation-service.ts", "packages/postgres-provider/src/received-quantity-projection.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/compiler/g2-module-conformance.test.ts", "test/compiler/reversibility-census.test.ts", "test/evidence/SUPPLIER-RETURN-1.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/composed-application-suite.ts", "test/helpers/customization-fixture.ts", "test/helpers/generate-fresh-tenant-full-replay-schema.ts", "test/helpers/stock-books-fixture.ts", "test/helpers/verified-fixture-release.ts", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/owner-clicks-sale.test.ts", "test/postgres/supplier-return.test.ts", "test/unit/combined-business-compose.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/purchasing-definition.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/goods-receipt.ts", "name": "billedOnOrderLine"}, {"path": "packages/postgres-provider/src/goods-receipt.ts", "name": "receiptMovementQuantity"}, {"path": "packages/postgres-provider/src/receiving-capability-executor.ts", "name": "supplierReturnAction"}, {"path": "packages/postgres-provider/src/received-quantity-projection.ts", "name": "returnRoles"}]}
```
