# BUILDER-STOCK-CYCLE-1 — Receive and ship the same item with two owner-built plans

Status: Merged in [PR #317](https://github.com/rainerp-com/2rain-greenfield/pull/317) at `909f5ce0f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49507737655).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49483957731

## Claims

A signed-in owner can add a priced receipt after publishing dispatch. Both plans remain active and the receipt supplies the stock and cost used by the sale.

## Decisions

The storage transition now uses the same inventory options as the physical target. Removing only the newly added options must still reproduce the old column fingerprint. Keep all existing type and constraint checks. The original tests still run on their original setup. A new PostgreSQL case runs on its own shard.

## Slices

The [combined case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49478627827/job/152316891705) began with no stock plans and no incoming movements. It activated both designs before placing the order. Staff received ten at CAD 2.50 instead of the planned CAD 3. The two shipments cost CAD 10 and CAD 5. The returns restored the inventory and journal while leaving the payment applied. Separate financial corrections then reversed the collection and sale.

## Controls

Band A. [The original save failed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49476144386/job/152308183658) because the transition treated existing issue and return options as a field type change. [Restoring the old check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49479252488) failed the regression. The test verifies both constraints and every old option, plus exactly one new receipt option in each domain.

## Gates

Astra accepted `a735de06e`. All 14 local checks passed. The combined test includes the same invoice, payment and stock reconciliation checks as the installed example.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts`.

## Filed

The fixture supplied accounts, grants, a second approver and a signed-in session. Operations used the gateway. This does not cover a supplier bill, stock reservations, cash refunds or browser controls.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-CYCLE-1","base":"9f8d706243689f80888febfa4ffc8136c9d8413f","head":"a735de06ea9f3e282e8f3d2424fb6afcff6f5d75","changedPaths":[".github/workflows/ci.yml","package.json","packages/compiler/src/storage.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-STOCK-CYCLE-1.expected-red.json","test/helpers/builder-stock-books.ts","test/helpers/reachability-producers.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-supply-for-sale.ts","test/postgres/staff-stock-cycle.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/compiler/src/storage.ts","name":"fieldsWithStockEffects"},{"path":"test/helpers/staff-fulfilled-sale.ts","name":"staffFulfilledSale"},{"path":"test/helpers/staff-supply-for-sale.ts","name":"publishSupplyForSale"}]}
```
