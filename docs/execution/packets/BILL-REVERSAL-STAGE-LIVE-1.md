# BILL-REVERSAL-STAGE-LIVE-1 — Verify private reversal staging in PostgreSQL

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Observe the stored reversal and refused calls before rolling back the test transaction.

## Decisions

These checks run before admission of the bill issuer. Approved posting and reversal remain open.

## Slices

[Implementation at `2ccd447c0`](https://github.com/rainerp-com/2rain-greenfield/commit/2ccd447c01f7aec6191350df53a7bf69790bb529). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/bill-clearing-history.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/bill-clearing-history.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-REVERSAL-STAGE-LIVE-1","base":"bad2b8f2487c43914ca59996db5fe59ca616e744","head":"2ccd447c01f7aec6191350df53a7bf69790bb529","changedPaths":["test/postgres/bill-clearing-history.test.ts"],"symbols":[]}
```
