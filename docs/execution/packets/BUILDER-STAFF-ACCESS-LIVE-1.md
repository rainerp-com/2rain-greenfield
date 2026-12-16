# BUILDER-STAFF-ACCESS-LIVE-1 — Observe changes to a staff permission

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Read the same published action before revocation, after revocation and after restoration.

## Decisions

The checks use existing roles. Assigning a role to a new staff member remains a separate workflow.

## Slices

[Implementation at `bad2b8f24`](https://github.com/rainerp-com/2rain-greenfield/commit/bad2b8f2487c43914ca59996db5fe59ca616e744). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/staff-stock-planning.test.ts) observe the result directly. See the integrated test run below.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ACCESS-LIVE-1","base":"698795bdf5ab38b885d552500eaf914435db8dcc","head":"bad2b8f2487c43914ca59996db5fe59ca616e744","changedPaths":["test/postgres/staff-stock-planning.test.ts"],"symbols":[]}
```
