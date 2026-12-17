# BUILDER-STOCK-CHART-CYCLE-1 — Use starter accounts for a signed-in purchase receipt and stock sale

Status: Merged in [PR #337](https://github.com/rainerp-com/2rain-greenfield/pull/337) at `7223c2076`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50094017284).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50015289002

## Claims

The owner stock cycle creates six required accounts through one starter chart approval. The signed-in test verifies the exact accounts for four settled invoice and receipt journal lines.

## Decisions

The starter adds all 31 Canadian accounts. The test also creates a second inventory account. Company grants and assigning accounts to stock operations still require the operator. The refund and stock planning tests retain the individual setup path.

## Slices

[Implementation at `b085063fd`](https://github.com/rainerp-com/2rain-greenfield/commit/b085063fdf81ed962c695e0c1f50819772b2097a). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50004005109).

## Controls

The stored chart has six distinct accounts matching the expected codes and roles. The replay retains the receipt and state. The four commercial journal lines must match each record, role, side and account after settlement and retry.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50013717130) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50015289002) checks the integrated tree at `8f415c0ce`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-CHART-CYCLE-1","base":"8e92ac211d9891143d9d3aa69516471d4bca0b72","head":"b085063fdf81ed962c695e0c1f50819772b2097a","changedPaths":["test/helpers/staff-applied-receipt.ts","test/helpers/staff-books-start.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stock-choices.ts","test/postgres/staff-stock-cycle.test.ts"],"symbols":[]}
```
