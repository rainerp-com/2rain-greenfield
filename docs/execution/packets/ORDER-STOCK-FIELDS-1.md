# ORDER-STOCK-FIELDS-1 — Select item, quantity and unit on both stock document lines

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

Explicit receipt and shipment graphs select three required fields on their own line. Original releases without a declaration retain their existing lookups.

## Decisions

Resolve all three field IDs from one selected record. Require one owner and the original type, width or precision, storage name and nullability. Use the resulting columns in the command readers, locked comparisons and inbound quantity checks.

## Slices

Two test graphs place alternate item, quantity and unit fields beside the original columns. The reader must pick the selected three independently of the supplied graph.

## Controls

Seven mutations covered ignored inputs, conflicting owners, wrong field contracts, scale, relation aliasing and required fields. All seven failed as expected and passed after restoration.

## Gates

Astra accepted `499df9321`. The focused purchase and sale suites passed 82 tests. TypeScript, lint and dependency boundaries passed.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="configured stock line" test/unit/purchasing-definition.test.ts test/unit/sales-definition.test.ts`.

## Filed

The tests supply the role declarations. The installed executors still use the supplied graphs. Carry validated mappings through publication, approval, execution and reconciliation before counting owner-built workflows.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-STOCK-FIELDS-1","base":"2ef6876c4e9599831937f696a5955757a0edcec1","head":"499df93210b411a9aa6c63707d92bf4da08111a2","changedPaths":["packages/postgres-provider/src/fulfillment-capability-executor.ts","packages/postgres-provider/src/fulfillment.ts","packages/postgres-provider/src/goods-receipt.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/received-quantity-projection.ts","packages/postgres-provider/src/receiving-capability-executor.ts","packages/postgres-provider/src/stock-line-fields.ts","test/evidence/ORDER-STOCK-FIELDS-1.expected-red.json","test/helpers/alternate-stock-columns.ts","test/unit/purchasing-definition.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/stock-line-fields.ts","name":"bindStockLineFields"},{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receiptLineColumn"},{"path":"packages/postgres-provider/src/fulfillment.ts","name":"fulfillmentLineColumn"}]}
```
