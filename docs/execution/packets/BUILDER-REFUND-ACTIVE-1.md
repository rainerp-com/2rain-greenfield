# BUILDER-REFUND-ACTIVE-1 — Use the active release in the preview

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Withhold choices when the staff view no longer matches the published definition.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `652cfed68`](https://github.com/rainerp-com/2rain-greenfield/commit/652cfed68231403d7888f7706008f323f945693b). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[3 mutation checks](../../../test/evidence/BUILDER-REFUND-ACTIVE-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-preview.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-ACTIVE-1","base":"b3890436a2c3e522eb3ebcb2ce3a9a8106dca220","head":"652cfed68231403d7888f7706008f323f945693b","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-ACTIVE-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-builder-preview.ts","test/postgres/reservation-live-read.test.ts","test/postgres/staff-field-preview.test.ts","test/postgres/staff-refund-preview.test.ts","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffRefundActivePreview"}]}
```
