# BUILDER-STAFF-ACCESS-1 — Determine the permissions a published action needs

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Use the actual draft, host query, settlement and return bindings from the release.

## Decisions

The checks use existing roles. Assigning a role to a new staff member remains a separate workflow.

## Slices

[Implementation at `c55401a35`](https://github.com/rainerp-com/2rain-greenfield/commit/c55401a35ff2f4801a918370c8bc645f7e5a9a8f). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[15 mutation checks](../../../test/evidence/BUILDER-STAFF-ACCESS-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/published-stock-access.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ACCESS-1","base":"47d941cdcc9ff4249e78320d87665e99d35d4199","head":"c55401a35ff2f4801a918370c8bc645f7e5a9a8f","changedPaths":["package.json","packages/customization/src/published-stock-access.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-STAFF-ACCESS-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/published-stock-access.test.ts"],"symbols":[{"path":"packages/customization/src/published-stock-access.ts","name":"publishedStockAccess"}]}
```
