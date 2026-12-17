# BUILDER-SALE-BOOKS-SETUP-1 — Use signed-in bookkeeping for the stock sale journeys

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The stock planning, sale and return tests start the books and add accounts with the same shared commands. The operator uses the resulting stock account IDs.

## Decisions

This is signed-in command evidence. Stock enrolment and route enablement remain privileged fixture steps. Neither a browser walkthrough nor a new permission is included.

## Slices

[Implementation at `49458936b`](https://github.com/rainerp-com/2rain-greenfield/commit/49458936b5c677c25b99f30e63fe0dfaf40874f3). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49859737671/job/153644030812).

## Controls

The [stock cycle](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49859737671/job/153644030746) and [same receipt refund](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49859737671/job/153644030796) also passed. The account helper compares durable facts before and after retries.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SALE-BOOKS-SETUP-1","base":"a3253e77069f4a29d90cd791ae398bbee64dc230","head":"49458936b5c677c25b99f30e63fe0dfaf40874f3","changedPaths":["test/helpers/builder-stock-books.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-return-refund.ts","test/postgres/staff-stock-planning.test.ts"],"symbols":[]}
```
