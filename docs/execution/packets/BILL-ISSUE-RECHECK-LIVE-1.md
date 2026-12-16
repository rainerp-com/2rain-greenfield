# BILL-ISSUE-RECHECK-LIVE-1 — Stage a reviewed split in PostgreSQL

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Use the real provider to recheck the draft and confirm that an unposted allocation cannot commit.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `467a20a1b`](https://github.com/rainerp-com/2rain-greenfield/commit/467a20a1b319580830fe18973c2399e8c0c34fbe). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/staff-receipt-payable.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-ISSUE-RECHECK-LIVE-1","base":"94768a31fd0486868ca19edb33b0cdbd364953e9","head":"467a20a1b319580830fe18973c2399e8c0c34fbe","changedPaths":["test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
