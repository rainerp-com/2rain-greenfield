# ORDER-STOCK-BOOKS-1 — Post a configured receipt into inventory and clearing

Status: Local PostgreSQL proof passed. Full integration checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49083852940

## Claims

A versioned post can carry its existing stock accounting binding under a new operation ID. The action, capability and document family must agree. A release without the action marker still requires the original operation ID. Transfers cannot opt in through an order marker.

## Decisions

Match the registered posting contract. Keep the existing grant, confirmation, role, release and reader requirements. The stock and accounting writers remain unchanged.

## Slices

In a clean company with test accounts, seven units at CAD 3.25 generated a CAD 22.75 inventory debit and a matching clearing credit. The same command ran twice with one stored key. The reconciliation returned zero difference, zero held and matching asset, entitlement, clearing and fact amounts.

## Controls

Before the change the compiler refused the renamed receipt with stockAccountingBinding. The local runner reproduced and restored all four order-books controls for configured names, legacy names, non-post actions and unrelated engines.

## Gates

Astra accepted 172c84481. Both PostgreSQL scenarios passed together in 295 seconds. Focused compiler and unit tests, lint, type checking and regeneration passed.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='released order actions' test/postgres/inventory-reconciliation-shipments.test.ts`.

## Filed

Only the shipment binding shape was checked for accounting. The financial shipment path, full returns, independent owner-built graphs and both blank-workspace cycles remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-STOCK-BOOKS-1","base":"a9966c4069d7fcd1f0cb17bf628fab1d463171b2","head":"172c844813f552b7fbcb37ed8eb7e4be6c07e235","changedPaths":["packages/canonical-model/src/order-action.ts","packages/canonical-model/src/stock-accounting.ts","test/evidence/ORDER-STOCK-BOOKS-1.expected-red.json","test/helpers/configured-order-source.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/canonical-model/src/order-action.ts","name":"matchesOrderPosting"},{"path":"packages/canonical-model/src/stock-accounting.ts","name":"stockAccountingProblem"}]}
```
