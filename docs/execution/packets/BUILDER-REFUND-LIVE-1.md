# BUILDER-REFUND-LIVE-1 — Check the credit picker in PostgreSQL

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Verify the signed-in preview stops offering the credit after access changes.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `a0a755309`](https://github.com/rainerp-com/2rain-greenfield/commit/a0a75530933f9bbe02c5d94edcc02fb073e5334d). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[2 mutation checks](../../../test/evidence/BUILDER-REFUND-LIVE-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-credit.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-LIVE-1","base":"075f0aab74c61e6b8745c6ab02d3ce781c52c631","head":"a0a75530933f9bbe02c5d94edcc02fb073e5334d","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-LIVE-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-refund-credit.test.ts","test/postgres/staff-refund-preview.test.ts"],"symbols":[]}
```
