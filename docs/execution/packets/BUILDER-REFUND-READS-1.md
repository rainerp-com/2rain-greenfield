# BUILDER-REFUND-READS-1 — Limit credit picker checks to relevant records

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

The fixture needed five live read checks instead of twenty-five. A company without eligible credits needed none.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `c3d5bea51`](https://github.com/rainerp-com/2rain-greenfield/commit/c3d5bea5136c093fdad6cf660eb55559619125b0). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[1 mutation checks](../../../test/evidence/BUILDER-REFUND-READS-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-READS-1","base":"834f35bc6a1f9d793e21dca2375b2b2ef5069856","head":"c3d5bea5136c093fdad6cf660eb55559619125b0","changedPaths":["packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-REFUND-READS-1.expected-red.json","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"packages/customization/src/customer-credit-refund.ts","name":"refundReferenceTargets"},{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"readableRefundReferences"}]}
```
