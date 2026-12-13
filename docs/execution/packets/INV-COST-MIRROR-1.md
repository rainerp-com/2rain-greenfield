# INV-COST-MIRROR-1 — Prevent a receipt reversal from repricing units left after an issue

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

The moving-average engine refuses a new receipt reversal if a later issue is still outstanding for the same item and currency.

## Decisions

Use the conservative option in INV-ENGINE-1 finding F8. Replaying stored facts still reconstructs the original pool. A new mirror must pass the check before it changes the pool.

## Slices

Receive five at 0.40 and five at 1.60, then issue four. Reversing the first receipt would leave one unit at 4.00. The engine refuses. Returning the issue first allows the receipt reversal.

## Controls

An independent reverse scan checks the decision. Tests include zero-cent issues, position within a document, restored history, different items and different currencies. All eight new controls and the 37 existing engine controls failed as intended and passed after restoration.

## Gates

Astra accepted `a439a4625`. All 71 focused costing and valuation tests passed.

## Test it yourself

Run `node --import tsx --test test/unit/inventory-costing*.test.ts test/unit/inventory-valuation.test.ts`.

## Filed

This protects new engine commands. PostgreSQL shipment journals and integration of the full pool history remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-COST-MIRROR-1","base":"1813092bde074cf0581f9adfe3cf90dc03187e29","head":"a439a4625ec419d3d8e37ea971673d1630d3d9dc","changedPaths":["packages/domain/src/inventory/costing/engine.ts","test/evidence/INV-COST-MIRROR-1.expected-red.json","test/helpers/costing-oracle.ts","test/unit/inventory-costing.test.ts"],"symbols":[{"path":"packages/domain/src/inventory/costing/engine.ts","name":"checkReceiptMirrors"}]}
```
