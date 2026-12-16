# BILL-CLAIM-ISSUE-CUT-1 — Observe an approved issue roll back after allocating receipts

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

A lock held in a disposable database stops the issuer at the idempotency receipt insert. Cancelling that insert after one claim and two allocations leaves the bill, entries and allocations unchanged. A new approval posts once. A separate order currency change while posting waits also prevents commitment.

## Decisions

The cut occurs before deferred commit checks. The test observes inserted tuple counters as well as committed state. It uses the same pilot instance for approval and confirmation and explicitly checks a different pilot refuses the approval. The range includes the void form change.

## Slices

[Implementation at `04b144937`](https://github.com/rainerp-com/2rain-greenfield/commit/04b144937195efd20359f6cfcb8c5cbc4c8b4c4a). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49846131157/job/153592676276).

## Controls

The issuer must reach the blocked statement. The counters must increase by one claim and two settlements. The approval must remain unconsumed and the transaction must leave no receipt or transition. Retrying the void preserves the stored invocation ID.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLAIM-ISSUE-CUT-1","base":"b55480bd934c5e3d9ef840e881b6c7fa7faa291a","head":"04b144937195efd20359f6cfcb8c5cbc4c8b4c4a","changedPaths":["apps/web/src/surface-runtime.ts","test/evidence/BUILDER-VOID-FORM-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
