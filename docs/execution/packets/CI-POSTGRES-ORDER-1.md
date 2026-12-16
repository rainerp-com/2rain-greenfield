# CI-POSTGRES-ORDER-1 — Run the longest PostgreSQL shards first

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49766833407

## Claims

Prioritize five historically long jobs while preserving the complete membership and the remaining order.

## Decisions

The ordered comparison detects a missing, duplicated or displaced shard. Runner availability still determines when a job actually starts.

## Slices

[Implementation at `602978bf7`](https://github.com/rainerp-com/2rain-greenfield/commit/602978bf7d7daa61f76b6ff72b07cd5b1d17320d). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49766833407).

## Controls

Moving the five shards back to their previous positions fails the ordering assertion.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49765678205) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49766833407) checks the integrated tree at `c9234acfd`.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-POSTGRES-ORDER-1","base":"0bce34d181a47e30fbc468f6bfa116c7274675fd","head":"602978bf7d7daa61f76b6ff72b07cd5b1d17320d","changedPaths":[".github/workflows/ci.yml","test/architecture/test-reachability.test.ts"],"symbols":[]}
```
