# BUILDER-BOOKS-FACTS-LIVE-1 — Compare company setup across enrolment

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Check the mapping before and after enrolment and refuse currency confirmation from another company.

## Decisions

These reads neither select accounts nor change the books. Owner confirmation remains open.

## Slices

[Implementation at `9ecab405a`](https://github.com/rainerp-com/2rain-greenfield/commit/9ecab405a12b47d03cc9d075837bac9aadc8a745). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/bill-receipt-balance.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-receipt-balance.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BOOKS-FACTS-LIVE-1","base":"6628582e02740c6a8ffbcc1e0e3073b8b21d224e","head":"9ecab405a12b47d03cc9d075837bac9aadc8a745","changedPaths":["test/postgres/bill-receipt-balance.test.ts"],"symbols":[]}
```
