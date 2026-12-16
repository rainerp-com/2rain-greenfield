# BILL-REVERSAL-STAGE-1 — Stage the original allocation in reverse

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Verify the approved claim before reversing the stored receipt shares in one transaction.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `f921a0894`](https://github.com/rainerp-com/2rain-greenfield/commit/f921a0894ea08b7c0b2acda1125c1a9e410c4d1f). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[18 mutation checks](../../../test/evidence/BILL-REVERSAL-STAGE-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/receipt-reversal-stage.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVERSAL-STAGE-1","base":"2226f2eb22ee7bcb99f15b2adea5961ae77c66ba","head":"f921a0894ea08b7c0b2acda1125c1a9e410c4d1f","changedPaths":["package.json","packages/postgres-provider/src/receipt-reversal-stage.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILL-REVERSAL-STAGE-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/receipt-reversal-stage.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-reversal-stage.ts","name":"stageReceiptReversal"}]}
```
