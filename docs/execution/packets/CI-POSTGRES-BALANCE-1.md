# CI-POSTGRES-BALANCE-1 — Separate eight long database tests

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Move each file to an independent job and retain the complete local and hosted inventories.

## Decisions

Elapsed time includes runner waits. A shorter individual job alone cannot establish a faster full run.

## Slices

[Implementation at `44a0cd861`](https://github.com/rainerp-com/2rain-greenfield/commit/44a0cd8617045ed9689a1f9d785e89834f511d30). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/architecture/test-reachability.test.ts) observe the result directly. See the integrated test run below.

## Gates

[Inventory posting](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49733555031) took 1,241 seconds. Shard 79 waited 639 seconds and ran for 1,374 seconds. The complete run took 2,074 seconds from first step to final completion.

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-POSTGRES-BALANCE-1","base":"e6403ed4faee35119cccc5507bc6327dce5fe452","head":"44a0cd8617045ed9689a1f9d785e89834f511d30","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/helpers/reachability-producers.ts","test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-reversal.test.ts","test/postgres/customer-credit.test.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/postgres/inventory-valuation.test.ts","test/postgres/payables.test.ts","test/postgres/signature-slot-rollback.test.ts","test/postgres/x3-guarded-moves.test.ts"],"symbols":[]}
```
