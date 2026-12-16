# BILL-CLEARING-RECONCILE-1 — Compare receipt clearing with journal history

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Check designated accounts against posted journal lines and report unposted allocations separately.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `292aded7c`](https://github.com/rainerp-com/2rain-greenfield/commit/292aded7c5d8074277467c0d9f8aaafe7f15c44b). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[8 mutation checks](../../../test/evidence/BILL-CLEARING-RECONCILE-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

[Private database checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49729966772) passed. The later reversal path must exclude claimed pairs from ordinary reversal matching. In migration 0180, both the claim and the ordinary match would otherwise identify the same journal line and report duplicateLink. The current issuer cannot commit this pair.

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-clearing-reconciliation.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLEARING-RECONCILE-1","base":"4b41444880577cd71f43c07cfe2fa0667c13fe87","head":"292aded7c5d8074277467c0d9f8aaafe7f15c44b","changedPaths":["db/migrations/0180_bill_clearing_reconciliation.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-CLEARING-RECONCILE-1.expected-red.json","test/postgres/bill-clearing-reconciliation.test.ts"],"symbols":[]}
```
