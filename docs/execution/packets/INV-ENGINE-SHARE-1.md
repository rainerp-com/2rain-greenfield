# INV-ENGINE-SHARE-1 — Share exact allocation without coupling the writer to an inventory module

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

The existing document writer and inventory engine use one implementation of minor-unit arithmetic, allocation and typed refusal.

## Decisions

Hosted run 49084676451 found four prohibited imports from the inventory module. Move the three pure files unchanged into the shared model. Keep the module exports and import the shared files directly in the writer.

## Slices

No accounting rule or storage contract changed. The module guard and its baseline are unchanged.

## Controls

The five affected engine controls follow the relocated implementations. All five and the two allocator integration controls failed for their declared reasons and passed after restoration.

## Gates

Astra accepted `54c6c3457`. The combined tree passed the dependency boundary check and 228 tests including both previously failing architecture checks.

## Test it yourself

Run `node --import tsx --test test/architecture/module-press-law.test.ts test/unit/inventory-costing*.test.ts test/unit/inventory-valuation.test.ts`.

## Filed

The shared allocator covers rounding. Shipping a valued item still needs a frozen stock movement and matching ledger entry.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-ENGINE-SHARE-1","base":"1e880c10c6d473712d47f72b720d033cd7c89eae","head":"54c6c345750bb9075c98c6d4cf7bdc6ce5ed84ea","changedPaths":["packages/canonical-model/src/costing/allocate.ts","packages/canonical-model/src/costing/rational.ts","packages/canonical-model/src/costing/refusal.ts","packages/domain/src/inventory/costing/engine.ts","packages/domain/src/inventory/costing/index.ts","packages/domain/src/inventory/costing/wip.ts","packages/postgres-provider/src/document-stock-cost.ts","test/evidence/INV-ENGINE-1.expected-red.json"],"symbols":[{"path":"packages/canonical-model/src/costing/allocate.ts","name":"allocateRelief"},{"path":"packages/canonical-model/src/costing/rational.ts","name":"roundHalfUp"}]}
```
