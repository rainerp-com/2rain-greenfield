# BUILDER-REFUND-SCREEN-1 — Show a refund proposal in Customize

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Keep the signed-in preview, save decision and review request separate.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `ee7f77bc2`](https://github.com/rainerp-com/2rain-greenfield/commit/ee7f77bc2a4cbacfdb836300873de4ca13716e7b). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[3 mutation checks](../../../test/evidence/BUILDER-REFUND-SCREEN-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-draft.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-SCREEN-1","base":"3822f8d98087506b7abd27effae33dee036173d1","head":"ee7f77bc2a4cbacfdb836300873de4ca13716e7b","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-runtime.ts","test/evidence/BUILDER-REFUND-SCREEN-1.expected-red.json","test/postgres/staff-refund-draft.test.ts"],"symbols":[]}
```
