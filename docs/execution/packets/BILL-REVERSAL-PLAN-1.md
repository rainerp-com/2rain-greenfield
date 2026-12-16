# BILL-REVERSAL-PLAN-1 — Plan a reversal from original allocations

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Require the original bill identity and disposition before computing the mirror entries.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `47d941cdc`](https://github.com/rainerp-com/2rain-greenfield/commit/47d941cdcc9ff4249e78320d87665e99d35d4199). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[18 mutation checks](../../../test/evidence/BILL-REVERSAL-PLAN-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/receipt-issue-reversal.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVERSAL-PLAN-1","base":"bfed2a752e1c87781ae390407a370f204df55025","head":"47d941cdcc9ff4249e78320d87665e99d35d4199","changedPaths":["package.json","packages/postgres-provider/src/receipt-issue-reversal.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILL-REVERSAL-PLAN-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/receipt-issue-reversal.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-issue-reversal.ts","name":"planReceiptIssueReversal"}]}
```
