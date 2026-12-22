# BUILDER-STAFF-ACCESS-READ-1 — Evaluate current stock permissions

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Report decisions only when the policy version remains consistent throughout the read.

## Decisions

The checks use existing roles. Assigning a role to a new staff member remains a separate workflow.

## Slices

[Implementation at `a4a8e6e74`](https://github.com/rainerp-com/2rain-greenfield/commit/a4a8e6e741a6e3b2c9d379aeb9fd7deab196dcea). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[9 mutation checks](../../../test/evidence/BUILDER-STAFF-ACCESS-READ-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/published-stock-access-read.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ACCESS-READ-1","base":"c55401a35ff2f4801a918370c8bc645f7e5a9a8f","head":"a4a8e6e741a6e3b2c9d379aeb9fd7deab196dcea","changedPaths":["package.json","packages/postgres-provider/src/published-stock-access-read.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-STAFF-ACCESS-READ-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/published-stock-access-read.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/published-stock-access-read.ts","name":"readPublishedStockAccess"},{"path":"packages/postgres-provider/src/published-stock-access-read.ts","name":"evaluateStockAccess"}]}
```
