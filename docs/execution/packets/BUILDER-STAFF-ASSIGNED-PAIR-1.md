# BUILDER-STAFF-ASSIGNED-PAIR-1 — Open purchase and sale orders under one company assignment

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

The invited employee opened orders for ten incoming and six outgoing units of one product under a single assignment.

## Decisions

An operator supplied the first grantor. The owner supplied the product and parties. Neither order created a movement.

## Slices

[Implementation at `63887b717`](https://github.com/rainerp-com/2rain-greenfield/commit/63887b717ce12557fb1f8997fce88b9d373a1a79). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49929924386).

## Controls

The check reads the stored orders and lines and tests both denials before assignment and after revocation. Both [assignment controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49930121295) passed after restoring the original test title.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ASSIGNED-PAIR-1","base":"2b6e8829636f070f3d68fd294be61f82331e3b64","head":"63887b717ce12557fb1f8997fce88b9d373a1a79","changedPaths":["test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
