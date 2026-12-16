# BUILDER-RESERVE-LIVE-1 — Read a signed-in order from PostgreSQL

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Compare the published line with the stored demand and actual movement records.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `e2c6170cf`](https://github.com/rainerp-com/2rain-greenfield/commit/e2c6170cf4ec55b065e7d74d54507d1f25c1050d). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/reservation-live-read.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/reservation-live-read.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-LIVE-1","base":"076a32ac8c1cb6eeb04339f7e3899ad63eae2861","head":"e2c6170cf4ec55b065e7d74d54507d1f25c1050d","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/helpers/reachability-producers.ts","test/postgres/reservation-live-read.test.ts"],"symbols":[]}
```
