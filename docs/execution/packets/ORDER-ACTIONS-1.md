# ORDER-ACTIONS-1 — Carry the exact authorized action through purchase and sales execution

Status: Branch CI passed at 527ed883e. PR and queue checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49062053365

## Claims

1. Receiving and fulfillment resolve the requested operation and read-back target together. Both executors keep that action with the prepared authorization and use it at execution.
2. A shared resolver accepts distinct operation sets and opaque names. It refuses missing, duplicate, wrong-namespace and crossed mappings. The production tables still use supplied operation IDs.
3. The shipment revision check stays on posting. Lifecycle replay retains its existing order.

## Decisions

- Preserve the six purchase and five sales actions and the separate amendment approval check. The caller cannot supply the mapping.
- [PR #282 CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49059023051) spent 1,715 seconds in sales test files and 984 in inventory posting. Move fulfillment and shipment reconciliation, together 358 seconds, to inventory posting. Both suites retain their original timeouts.

## Slices

- One exact routing rule for two engines, measured with supplied and alternate names.

## Controls

- [Lifecycle replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49062056911) still rejects moving the revision check ahead of replay.

## Gates

- 62 order definition tests and 20 reachability tests passed. Type checks, lint and control validation passed. Astra confirmed the eleven action mappings and replay behavior at 527ed883e. After joining TRAIN-11, [16036d5f9](https://github.com/rainerp-com/2rain-greenfield/tree/16036d5f92bcb834371f636538b290076fabad57) passed all 93 definition and reachability tests plus four PostgreSQL fulfillment and reconciliation checks. The PR and merge queue must still pass.

## Test it yourself

Run `node --import tsx --test test/unit/purchasing-definition.test.ts test/unit/sales-definition.test.ts`. Check that a same-named operation from a different namespace cannot select a shipment action and two different operation sets stay separate.

## Filed

- Emit the action table from the released configuration, select the correct binding per instance and exercise two independently built order types through posting and replay.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ORDER-ACTIONS-1","base":"a1197d50723299e833efb131ae537148397f2ec0","head":"527ed883ea4839ab5c4d6ad89bc7d20a6c63b616","changedPaths":["packages/postgres-provider/src/fulfillment-capability-executor.ts","packages/postgres-provider/src/order-action-routes.ts","packages/postgres-provider/src/receiving-capability-executor.ts","test/evidence/SALE-FULFILLMENT.expected-red.json","test/postgres/fulfillment.test.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/unit/purchasing-definition.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/order-action-routes.ts","name":"bindOrderActions"},{"path":"packages/postgres-provider/src/receiving-capability-executor.ts","name":"inboundActions"},{"path":"packages/postgres-provider/src/fulfillment-capability-executor.ts","name":"outboundActions"}]}
```
