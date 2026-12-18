# CI-SURFACES-BALANCE-1 — Move pricing off the planner browser worker

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

Moving order pricing to the default worker lets the second worker begin its planner check earlier.

## Decisions

The baseline job timed out after slow browser installation. No timeout changed. The actual saving depends on worker startup and other tests.

## Slices

[Implementation at `c4fc14133`](https://github.com/rainerp-com/2rain-greenfield/commit/c4fc14133387f5bde7b79d96b5c74f0fb722c5fa). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49917708992).

## Controls

The browser listing kept all 115 cases across 19 files exactly once. Omitting or duplicating a case failed the comparison. All 22 focused architecture checks then passed.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-SURFACES-BALANCE-1","base":"a856f0d13c9ddf092121035e37c62abd37ccc25f","head":"c4fc14133387f5bde7b79d96b5c74f0fb722c5fa","changedPaths":["apps/web/playwright.shared.ts","test/architecture/test-reachability.test.ts"],"symbols":[]}
```
