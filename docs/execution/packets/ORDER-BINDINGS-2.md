# ORDER-BINDINGS-2 — Select the records and action together for each order

Status: Two purchase and two sale configurations passed focused tests. Integrated checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49071407708

## Claims

1. A single index per engine can select either of two independent action sets and their storage bindings. It refuses duplicate operation IDs, shared targets, missing actions and foreign namespaces. Each operation must read back from its bound entity.
2. The outbound resolver accepts nine explicit links for the order, its lines, reservations, shipments, corrections and progress. It resolves the corresponding columns even when the supplied links still exist.
3. An inbound or outbound role cannot take a table occupied by another entity in the same storage definition.

## Decisions

- Carry the selected binding in the authorization. The existing executors still supply exactly one configuration. The movement ledger, stock masters, fields, accounting and approval rules are unchanged.
- No client input selects a binding. Tests construct two graphs from one compiled storage target. The alternative graph is a test fixture. Owner configuration and posting across those graphs remain open.

## Slices

- The same routing code resolves all six inbound and five outbound actions for two independent sets, with different operation names and record identities.

## Controls

- [Four hosted controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49070873621) passed for graph selection, operation overlap, shared columns and namespace handling.
- Astra identified a cross-graph receipt table alias at d559776ae. A focused test failed on the original code and passed at 8bd1c2405. [Hosted table control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49071287807).

## Gates

- 78 purchase and sale definition tests passed locally. The 75 architecture checks for module boundaries and names passed. The existing shipment vocabulary count fell from nine to eight.
- These tests observe route and table selection. They do not run a second inventory posting. The merge queue remains the acceptance gate.

## Test it yourself

Run `node --import tsx --test --test-concurrency=1 test/unit/purchasing-definition.test.ts test/unit/sales-definition.test.ts`. Look for the two action sets and the shared-table refusal.

## Filed

- Add the released configuration reader and field bindings. Submit, replay, reverse and reconcile real stock and accounting effects for a custom buy and sell cycle.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-BINDINGS-2","base":"df33533f1c77f9231b61930893b6bb88a8d6dfce","head":"8bd1c240574ef3b8562f02c599726f995c631840","changedPaths":["packages/postgres-provider/src/fulfillment-capability-executor.ts","packages/postgres-provider/src/fulfillment.ts","packages/postgres-provider/src/goods-receipt.ts","packages/postgres-provider/src/order-action-routes.ts","packages/postgres-provider/src/receiving-capability-executor.ts","test/evidence/ORDER-BINDINGS-2.expected-red.json","test/evidence/SHIP-ROLES-1.expected-red.json","test/unit/purchasing-definition.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/order-action-routes.ts","name":"bindOrderActionSets"},{"path":"packages/postgres-provider/src/fulfillment.ts","name":"fulfillmentBinding"},{"path":"packages/postgres-provider/src/goods-receipt.ts","name":"receiptBinding"},{"path":"packages/postgres-provider/src/receiving-capability-executor.ts","name":"inboundActionSets"},{"path":"packages/postgres-provider/src/fulfillment-capability-executor.ts","name":"outboundActionSets"}]}
```
