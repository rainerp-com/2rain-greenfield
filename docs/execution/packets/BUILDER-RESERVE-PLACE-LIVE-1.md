# BUILDER-RESERVE-PLACE-LIVE-1 — Compare availability with stored balances

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Read the published order under a staff view and compare the location with the inventory records.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `6473e5f32`](https://github.com/rainerp-com/2rain-greenfield/commit/6473e5f32ceff10988a17b0a3c8f5e5f26d575a3). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/reservation-live-read.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/reservation-live-read.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-PLACE-LIVE-1","base":"780c765f04ad420651c0ea6b6285ae94bb589630","head":"6473e5f32ceff10988a17b0a3c8f5e5f26d575a3","changedPaths":["test/postgres/reservation-live-read.test.ts"],"symbols":[]}
```
