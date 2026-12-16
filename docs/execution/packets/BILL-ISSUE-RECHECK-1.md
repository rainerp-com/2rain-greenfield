# BILL-ISSUE-RECHECK-1 — Recheck the reviewed bill before allocation

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Rebuild the approved receipt split for a fresh claim in the same transaction.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `bfed2a752`](https://github.com/rainerp-com/2rain-greenfield/commit/bfed2a752e1c87781ae390407a370f204df55025). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[10 mutation checks](../../../test/evidence/BILL-ISSUE-RECHECK-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/receipt-issue-stage.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-ISSUE-RECHECK-1","base":"ca4d854228d8a0a99ed8f79a4d821c984c530910","head":"bfed2a752e1c87781ae390407a370f204df55025","changedPaths":["package.json","packages/postgres-provider/src/receipt-issue-stage.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILL-ISSUE-RECHECK-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/receipt-issue-stage.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/receipt-issue-stage.ts","name":"stageReceiptIssue"}]}
```
