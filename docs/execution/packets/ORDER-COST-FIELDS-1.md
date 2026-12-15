# ORDER-COST-FIELDS-1 — Select the actual cost field for stock receipts

Status: Merged in [PR #305](https://github.com/rainerp-com/2rain-greenfield/pull/305) at `b21128938`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49302369334).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49259009722

## Claims

A receiving operation can declare the field for its actual unit cost. Posting and journal validation use that field, even when the agreed order price differs.

## Decisions

Require operation reader 121 for inbound orderAction/v3. Keep cost status and currency separate. The cost must be a nullable exact decimal on the receipt line so absence remains distinct from zero. Existing operation versions retain their supplied lookup.

## Slices

The [six database tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49251291814) cover a release with renamed fields. Seven units at CAD 3.25 booked CAD 22.75 in inventory and clearing despite a CAD 3 order price. Replay, shipment and both reversals reconciled.

## Controls

Band A. Five [unit controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49249457540) cover the reader, direction, nullable contract, physical nullability and selected column. The database controls initially stopped at an invalid test price. After using the canonical input 3, the [lock and journal controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49251331567) both distinguished quantity from cost.

## Gates

Astra accepted `f4d005576`. All three focused release tests passed. All 14 local checks passed on the final fixture.

## Test it yourself

Run `node --import tsx --test test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

Uses a developer-authored release with the supplied order graph and configured grants. Signed-in field binding and reporting are separate work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-COST-FIELDS-1","base":"f82a629c00ed9f5f9b82bd35e89e7d90c4baefad","head":"f4d005576f9cfd58d51dc241d9d4fd8181c316b2","changedPaths":["packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/order-action.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/order-stock-lines.ts","packages/postgres-provider/src/goods-receipt.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/stock-line-fields.ts","test/evidence/ORDER-COST-FIELDS-1.expected-red.json","test/helpers/configured-order-source.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/order-action.ts","name":"declaresOrderReceiptCost"},{"path":"packages/compiler/src/order-stock-lines.ts","name":"resolveStockLineColumns"}]}
```
