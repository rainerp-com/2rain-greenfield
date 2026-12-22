# BUILDER-BOOKS-ROUTES-LIVE-1 — Check stock posting routes after publication

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Resolve the released operation against the installed stock accounting routes.

## Decisions

These reads neither select accounts nor change the books. Owner confirmation remains open.

## Slices

[Implementation at `698795bdf`](https://github.com/rainerp-com/2rain-greenfield/commit/698795bdf5ab38b885d552500eaf914435db8dcc). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/builder-line-billing.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-line-billing.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BOOKS-ROUTES-LIVE-1","base":"f921a0894ea08b7c0b2acda1125c1a9e410c4d1f","head":"698795bdf5ab38b885d552500eaf914435db8dcc","changedPaths":["test/postgres/builder-line-billing.test.ts"],"symbols":[]}
```
