# BUILDER-STAFF-ROLE-LIVE-1 — Verify the published role catalog

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Compare the new permissions with the earlier role version and check that nobody was assigned.

## Decisions

The checks use existing roles. Assigning a role to a new staff member remains a separate workflow.

## Slices

[Implementation at `860da87c6`](https://github.com/rainerp-com/2rain-greenfield/commit/860da87c69c981b0d65fa4c2d73dd10a60491139). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/staff-stock-planning.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ROLE-LIVE-1","base":"292aded7c5d8074277467c0d9f8aaafe7f15c44b","head":"860da87c69c981b0d65fa4c2d73dd10a60491139","changedPaths":["test/postgres/staff-stock-planning.test.ts"],"symbols":[]}
```
