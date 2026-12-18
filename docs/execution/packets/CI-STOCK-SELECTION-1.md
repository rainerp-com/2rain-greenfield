# CI-STOCK-SELECTION-1 — Run stock account selection with the core unit suite

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

The core suite and both inventories now include the stock selection tests.

## Decisions

Only generated membership changed. The linked run records the missing registration.

## Slices

[Implementation at `0e963cb6a`](https://github.com/rainerp-com/2rain-greenfield/commit/0e963cb6a47154222439cc092af45d10b4554989). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958481053).

## Controls

The generator refused the unregistered file. After regeneration it reported all values current. The package script kept its previous contents and appended the test exactly once.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/unit/published-stock-books-selection.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-STOCK-SELECTION-1","base":"b37e6dd2471a51694a33e1d0345df1738fd21ae8","head":"0e963cb6a47154222439cc092af45d10b4554989","changedPaths":["package.json","test/architecture/repository-hygiene.test.ts","test/helpers/reachability-producers.ts"],"symbols":[]}
```
