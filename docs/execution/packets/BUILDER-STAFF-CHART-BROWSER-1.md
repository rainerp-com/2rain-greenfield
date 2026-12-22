# BUILDER-STAFF-CHART-BROWSER-1 — Create accounts together from the starter chart

Status: Merged in [PR #336](https://github.com/rainerp-com/2rain-greenfield/pull/336) at `7a3ec893a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50009193553).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50001139466

## Claims

After starting the books and creating one manual account, a signed-in owner added 31 active accounts using the Canadian starter in one additional approval.

## Decisions

The fixture supplied a company bookkeeping grant and revoked it afterward. Version 2 adds inventory and customer credits. The screen suggests 1. No stock assignment or grant is created by the chart.

## Slices

[Implementation at `381070108`](https://github.com/rainerp-com/2rain-greenfield/commit/38107010824fbcbae95ad40727a4d37488948011). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49992072051).

## Controls

The browser entered canada, 2 and CA. The test reads the original account, all 32 distinct IDs, the 31 active additions, seven expected role codes and the additional approval for that company and principal.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49997818547) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50001139466) checks the integrated tree at `abf8cca08`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-CHART-BROWSER-1","base":"8e92ac211d9891143d9d3aa69516471d4bca0b72","head":"38107010824fbcbae95ad40727a4d37488948011","changedPaths":["test/helpers/staff-books-browser.ts","test/postgres/staff-books-start.test.ts"],"symbols":[]}
```
