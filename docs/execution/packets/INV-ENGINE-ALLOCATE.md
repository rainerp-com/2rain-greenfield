# INV-ENGINE-ALLOCATE — Share rounding and allocation when a document takes stock

Status: Local comparisons passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

Documents that take stock use the shared engine to distribute minor units by currency. Each exhausted item contributes exactly its remaining balance. Open items share the remaining rounding adjustment. The stock facts retain negative issue amounts.

## Decisions

This starts the P4A integration from [INV-ENGINE-1](INV-ENGINE-1.md). The existing history reader, exact coverage calculations and mirrored returns stay in place. Only the allocator and rounding move to the shared implementation. A typed refusal from the engine maps to the existing stock cost pool refusal.

## Slices

The old implementation at `df33533f1` produced the saved digest of all 144 frozen outputs. The set varies cost, currency and issue size across two items. Each case runs with the lines in both orders. A separate example distributes two cents across four lines. The last two units of one item take its final cent even when the other two lines have larger fractions.

## Controls

The two new controls reverse the sign or remove the exhausted flag. Both failed for the intended reason and passed after restoration. The four X9 controls targeting this file passed unchanged. The residual test retains the original exact deltas. It now also reports a last-unit refusal when a mutation leaves fractional book value that the shared allocator rejects before returning deltas.

## Gates

Astra accepted `1813092bd`. All 66 costing and valuation tests passed locally. Lint, boundary checks and integrated TypeScript passed.

## Test it yourself

Run `node --import tsx --test test/unit/inventory-valuation.test.ts test/unit/inventory-costing*.test.ts`.

## Filed

The engine swap remains partial. Preserve existing coverage and return semantics while resolving reversal of part-consumed receipts. Shipment journals require company-wide pool serialization, frozen cost evidence, full reversal and reconciliation.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-ENGINE-ALLOCATE","base":"df33533f1c77f9231b61930893b6bb88a8d6dfce","head":"1813092bde074cf0581f9adfe3cf90dc03187e29","changedPaths":["packages/postgres-provider/src/document-stock-cost.ts","test/evidence/INV-ENGINE-ALLOCATE.expected-red.json","test/unit/inventory-valuation.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/document-stock-cost.ts","name":"freezeStockCosts"}]}
```
