# BUILDER-ISSUE-BOOKS-1 — Post and reverse the cost of configured issues

Status: Merged in [PR #298](https://github.com/rainerp-com/2rain-greenfield/pull/298) at `2796d018b`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49214111627).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49208414418

## Claims

After administrator setup, a separately approved moving average stock issue posts inventory and cost of sales in an enrolled company. A confirmed full return reverses the original entry. The customer payment remains applied.

## Decisions

Enable each released action separately for each company. Include the posting choice in the valuation digest and confirmation. Check the frozen components against the shared relief calculation and use the existing journal writer. Require the same transaction, grant and movement at commit. Lock the designated accounts in writer order before deciding whether to hold a journal.

## Slices

The installed configuration received ten units at CAD 2.50. The issue of six left CAD 10.00 of inventory and posted CAD 15.00 of cost. The customer paid CAD 33.06. Returning six reversed the expense and left the receipt clearing entitlement intact. A separate session retired the expense account while a return waited. The return held with no new journal. Releasing failed until repair. One exact mirror then posted and a second release failed.

## Controls

Band A. [Six controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49206343915) for setup, both confirmation summaries, the retirement wait and both sides of reconciliation. [A seventh and the repeated retirement control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49208144414) show release must wait for repair. Preserve the existing movement, rounding, funding, entitlement and reconciliation controls on the replacement SQL.

## Gates

Astra accepted `8cc5b1345`. The [four billing cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49208139111) passed. The [stock suites](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49205041531) covered the existing order, receiving, document and accounting paths before the account lock changes. The generated SQL control count and live target checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-line-billing.test.ts`.

## Filed

The purchase order and receipt route were supplied. An administrator configured the accounts and enabled the actions. The signed-in journey from blank, partial fulfillment, a customer refund and a combined supplier settlement remain separate work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ISSUE-BOOKS-1","base":"668388829e45038c1894e072cdf8ddbb0581b45a","head":"8cc5b1345f7b24d824e08291ac00b440cc5d857c","changedPaths":["apps/web/src/component-registry.ts","apps/web/test/surface-runtime-contract.test.ts","db/migrations/0165_document_stock_books.sql","db/schema.snapshot.json","packages/postgres-provider/src/document-stock-cost-inputs.ts","packages/postgres-provider/src/document-stock-executor.ts","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json","test/evidence/BUILDER-VALUED-DEMAND-1.expected-red.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/helpers/builder-fulfillment.ts","test/helpers/builder-stock-books.ts","test/postgres/builder-line-billing.test.ts"],"symbols":[{"path":"test/helpers/builder-stock-books.ts","name":"enrolBuilderBooks"}]}
```
