# BUILDER-RESERVE-PLACE-1 — Read competing holds and on-hand stock

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Withhold totals when filters or a changed read would hide part of the available balance.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `780c765f0`](https://github.com/rainerp-com/2rain-greenfield/commit/780c765f04ad420651c0ea6b6285ae94bb589630). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[18 mutation checks](../../../test/evidence/BUILDER-RESERVE-PLACE-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-place-figures.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-PLACE-1","base":"a0a75530933f9bbe02c5d94edcc02fb073e5334d","head":"780c765f04ad420651c0ea6b6285ae94bb589630","changedPaths":["package.json","packages/postgres-provider/src/fulfillment-read-model.ts","packages/postgres-provider/src/reservation-place-figures.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RESERVE-PLACE-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/reservation-place-figures.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/reservation-place-figures.ts","name":"readReservationPlaceFigures"}]}
```
