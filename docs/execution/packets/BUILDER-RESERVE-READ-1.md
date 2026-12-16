# BUILDER-RESERVE-READ-1 — Read demand on a published order

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Follow the selected header and line links under the active release.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `b3890436a`](https://github.com/rainerp-com/2rain-greenfield/commit/b3890436a2c3e522eb3ebcb2ce3a9a8106dca220). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[17 mutation checks](../../../test/evidence/BUILDER-RESERVE-READ-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-line-read.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-READ-1","base":"ffe65e0930b76d0debe73a9f008a29017faa1f27","head":"b3890436a2c3e522eb3ebcb2ce3a9a8106dca220","changedPaths":["package.json","packages/postgres-provider/src/reservation-line-read.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RESERVE-READ-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/reservation-line-read.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/reservation-line-read.ts","name":"readReservationOrderLine"}]}
```
