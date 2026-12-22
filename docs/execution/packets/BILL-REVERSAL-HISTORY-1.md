# BILL-REVERSAL-HISTORY-1 — Read original bill settlements

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Read the original entitlement and matching journal evidence before a proposed reversal.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `9420996ef`](https://github.com/rainerp-com/2rain-greenfield/commit/9420996ef673eaff7acb1753ee84b931356b190d). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[21 mutation checks](../../../test/evidence/BILL-REVERSAL-HISTORY-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/receipt-reversal-history.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVERSAL-HISTORY-1","base":"47d941cdcc9ff4249e78320d87665e99d35d4199","head":"9420996ef673eaff7acb1753ee84b931356b190d","changedPaths":["package.json","packages/postgres-provider/src/receipt-reversal-history.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILL-REVERSAL-HISTORY-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/receipt-reversal-history.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-reversal-history.ts","name":"planStoredReceiptReversal"},{"path":"packages/postgres-provider/src/receipt-reversal-history.ts","name":"readReversalHistory"}]}
```
