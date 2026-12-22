# CI-REFUND-SPLIT-1 — Separate refund publication from draft checks

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Share the setup and run both unchanged test bodies on separate database jobs.

## Decisions

Elapsed time includes runner waits. A shorter individual job alone cannot establish a faster full run.

## Slices

[Implementation at `834f35bc6`](https://github.com/rainerp-com/2rain-greenfield/commit/834f35bc6a1f9d793e21dca2375b2b2ef5069856). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/architecture/test-reachability.test.ts) observe the result directly. See the integrated test run below.

## Gates

[Both jobs passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49735373267). They ran concurrently for 561 and 804 seconds after the earlier combined file exceeded its 18-minute limit.

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-REFUND-SPLIT-1","base":"31e9e39ec59463d71c06ab9a4dc703177fb0cf25","head":"834f35bc6a1f9d793e21dca2375b2b2ef5069856","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/helpers/reachability-producers.ts","test/helpers/staff-customer-credit.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-refund-publication.test.ts"],"symbols":[]}
```
