# BUILDER-STAFF-ASSIGNED-WRITE-1 — Check the assigned employee’s first sale

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

An invited employee opened a six-unit sale against the owner’s customer. The signed-in service persisted the customer, status and quantity.

## Decisions

The company already has a grantor. Order entry uses the service.

## Slices

[Implementation at `6c5174cb7`](https://github.com/rainerp-com/2rain-greenfield/commit/6c5174cb76f4f7dc7eed0d05d5d0ecda1db3b0eb). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49923517466).

## Controls

The test compares existing rows with the saved order and refuses another creation after revocation.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ASSIGNED-WRITE-1","base":"a856f0d13c9ddf092121035e37c62abd37ccc25f","head":"6c5174cb76f4f7dc7eed0d05d5d0ecda1db3b0eb","changedPaths":["test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
