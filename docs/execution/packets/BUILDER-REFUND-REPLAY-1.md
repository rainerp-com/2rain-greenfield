# BUILDER-REFUND-REPLAY-1 — Replay a refund proposal

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Rebuild the exact proposal against the active parent including the posting bindings.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `6ff194998`](https://github.com/rainerp-com/2rain-greenfield/commit/6ff1949988d439ed1bf4b4d221c8874f6f6cb36c). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[2 mutation checks](../../../test/evidence/BUILDER-REFUND-REPLAY-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-REPLAY-1","base":"e9f8d84f6e805ba23938ba60899f9f7ff51c8fb2","head":"6ff1949988d439ed1bf4b4d221c8874f6f6cb36c","changedPaths":["packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/customization-service.ts","test/evidence/BUILDER-REFUND-REPLAY-1.expected-red.json","test/unit/customer-credit-refund.test.ts"],"symbols":[{"path":"packages/customization/src/customer-credit-refund.ts","name":"matchesCustomerCreditRefund"}]}
```
