# CI-EVIDENCE-PARALLEL-1 — Run independent evidence checks in parallel

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Allow sixteen independent hosted controls at a time while retaining every selected check.

## Decisions

Elapsed time includes runner waits. A shorter individual job alone cannot establish a faster full run.

## Slices

[Implementation at `601bcc1b9`](https://github.com/rainerp-com/2rain-greenfield/commit/601bcc1b90bb8e2e027e14ca362b3976ec4756e0). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/architecture/evidence-on-demand.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/architecture/evidence-on-demand.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-EVIDENCE-PARALLEL-1","base":"bf741045a6459353940bfcf57dc6ff4b2af27867","head":"601bcc1b90bb8e2e027e14ca362b3976ec4756e0","changedPaths":[".github/workflows/evidence.yml",".github/workflows/main-evidence.yml","test/architecture/evidence-on-demand.test.ts","test/architecture/main-push.test.ts"],"symbols":[]}
```
