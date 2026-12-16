# BUILDER-REFUND-STAFF-1 — Preview readable customer credits

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Require a current read of the credit type and its customer before offering the choice.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `ffe65e093`](https://github.com/rainerp-com/2rain-greenfield/commit/ffe65e0930b76d0debe73a9f008a29017faa1f27). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[2 mutation checks](../../../test/evidence/BUILDER-REFUND-STAFF-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-STAFF-1","base":"6ff1949988d439ed1bf4b4d221c8874f6f6cb36c","head":"ffe65e0930b76d0debe73a9f008a29017faa1f27","changedPaths":["packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-REFUND-STAFF-1.expected-red.json","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"packages/customization/src/customer-credit-refund.ts","name":"customerCreditRefundPreview"},{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffRefundPreview"}]}
```
