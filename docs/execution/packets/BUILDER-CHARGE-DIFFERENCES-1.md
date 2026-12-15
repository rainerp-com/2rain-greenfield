# BUILDER-CHARGE-DIFFERENCES-1 — See unit price differences and excess quantities on a saved charge

Status: Merged in [PR #317](https://github.com/rainerp-com/2rain-greenfield/pull/317) at `909f5ce0f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49507737655).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49484063313

## Claims

The saved comparison shows the exact price difference per unit. It flags when visible lines on this charge add up to more than the selected receipt line.

## Decisions

Reuse the current parent-scoped list, selected record and checked source records. Only count distinct lines using the same receipt line, request line and unit. The price calculation also requires the same currency. No new grants or journal reads.

## Slices

[Signed-in comparison](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49481535621/job/152326059882) showed CAD 1 higher per unit, cleared the difference after correction and flagged six units against five. Adding lines for another receipt and another unit left the excess at one. The evaluation history and ledger stayed unchanged on page reads.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49481745300) cover price precision, currency, units, line selection, deduplication and receipt identity.

## Gates

Astra accepted `8428829ff`. All 14 local checks and two display tests passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

Only visible lines on this charge are compared. This does not total previous bills, identify a posted receipt, declare a hold or authorize payment.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-DIFFERENCES-1","base":"a735de06ea9f3e282e8f3d2424fb6afcff6f5d75","head":"8428829ff5a8b90c32f8d447a4d3ba6597dde4ad","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/saved-charge-differences.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/postgres-provider/src/staff-charge-sources.ts","test/evidence/BUILDER-CHARGE-DIFFERENCES-1.expected-red.json","test/helpers/staff-save-charge.ts"],"symbols":[{"path":"apps/web/src/saved-charge-differences.ts","name":"savedChargeDifferences"},{"path":"packages/postgres-provider/src/staff-charge-sources.ts","name":"staffChargeSources"}]}
```
