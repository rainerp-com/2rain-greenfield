# BUILDER-STOCK-SALE-CHOICE-1 — Share the inventory choice with sales and returns

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

A common setup now exercises the second inventory account through receipt, shipment and return.

## Decisions

No engine or permission changed. Replacing the separate test setup added three lines net.

## Slices

[Implementation at `0317812eb`](https://github.com/rainerp-com/2rain-greenfield/commit/0317812eb8801d0eb6537e12c78deb469321e4a8). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49969520033).

## Controls

The signed-in tests check account identities, missing selections, revocation and persisted journal legs.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-return-refund.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-SALE-CHOICE-1","base":"3e3db4e4fc8ec5a2b5430637092ed48ae28601a1","head":"0317812eb8801d0eb6537e12c78deb469321e4a8","changedPaths":["test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stock-choices.ts","test/helpers/staff-stored-receipt.ts"],"symbols":[]}
```
