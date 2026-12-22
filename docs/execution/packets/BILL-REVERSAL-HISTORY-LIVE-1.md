# BILL-REVERSAL-HISTORY-LIVE-1 — Check missing reversal history in PostgreSQL

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Refuse a reversal without a stored bill and keep internal reads unavailable to runtime callers.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `94768a31f`](https://github.com/rainerp-com/2rain-greenfield/commit/94768a31fd0486868ca19edb33b0cdbd364953e9). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/bill-clearing-history.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-clearing-history.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVERSAL-HISTORY-LIVE-1","base":"9420996ef673eaff7acb1753ee84b931356b190d","head":"94768a31fd0486868ca19edb33b0cdbd364953e9","changedPaths":["test/postgres/bill-clearing-history.test.ts"],"symbols":[]}
```
