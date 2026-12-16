# BUILDER-RESERVE-CAPACITY-1 — Bound reservation quantity

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Use the lesser of open demand and available inventory.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `075f0aab7`](https://github.com/rainerp-com/2rain-greenfield/commit/075f0aab74c61e6b8745c6ab02d3ce781c52c631). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[18 mutation checks](../../../test/evidence/BUILDER-RESERVE-CAPACITY-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-capacity.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-CAPACITY-1","base":"652cfed68231403d7888f7706008f323f945693b","head":"075f0aab74c61e6b8745c6ab02d3ce781c52c631","changedPaths":["package.json","packages/postgres-provider/src/reservation-capacity.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RESERVE-CAPACITY-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/reservation-capacity.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/reservation-capacity.ts","name":"reservationCapacity"}]}
```
