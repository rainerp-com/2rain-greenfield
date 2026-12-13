# MAP-FIXTURE-1 — Install the planner map once for the two browser checks

Status: Local checks passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49103553872

## Claims

The tablet geometry check and the phone journey use separate browser contexts against one read-only set of two stops.

## Decisions

The alignment job built a second copy of the same map and ran past five minutes in [two](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49084303658/job/150987733635) [runs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49099247329/job/151033606318). Use the existing surfaces worker to install the map once. Keep both test names, assertion sets and page budgets. Loading either test by itself still starts a fixture.

## Slices

Playwright lists three tests in each file. The surfaces producer now owns the tablet check alongside the phone interaction test. The isolated loader still needs no live server. The browser producer still runs the shared geometry, deliberate misalignment and sidebar checks.

## Controls

On the tablet the same painted-box measurements must detect the button shifted by five pixels. The shared alignment test still checks the list control independently.

## Gates

Astra accepted `04d21ddf8`. Focused ESLint, Prettier and Playwright discovery passed. The linked hosted run checks the pages and executed-file receipts.

## Test it yourself

Run `cd apps/web && pnpm exec playwright test --config=playwright.surfaces.config.ts planner-map.spec.ts`.

## Filed

Discovery alone does not establish browser success. No business logic changed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MAP-FIXTURE-1","base":"db8eb7001220630f2fbf940e01f694532dbe061c","head":"04d21ddf8fbc919930e3c3aa12e1ea8f07baaeba","changedPaths":["apps/web/test/browser/measure-alignment.ts","apps/web/test/browser/planner-map.spec.ts","apps/web/test/browser/ui-alignment.spec.ts"],"symbols":[{"path":"apps/web/test/browser/measure-alignment.ts","name":"measureAlignment"}]}
```
