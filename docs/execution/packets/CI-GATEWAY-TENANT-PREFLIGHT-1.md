# CI-GATEWAY-TENANT-PREFLIGHT-1 — Check gateway contracts, tenant inventory and shell buttons before the full matrix

Status: Merged in [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) at `7444d0c41`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870

## Claims

Preflight runs the existing gateway tests when their source files change. A migration, schema snapshot or tenant inventory change selects the tenant checks. Web source changes also select the Learn tour inventory. The live PostgreSQL enumeration stays in full CI.

## Decisions

The [first preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49909658748) passed in 199 seconds. The [full matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49910604833) then found errors in [integration](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49910604833/job/153822779617) and [architecture](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49910604833/job/153822780374). The added step caught both locally in 5.1 seconds. [Unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49910604833/job/153822779234) also found a missing entry for the credit picker’s Review button after nearly 24 minutes. The expanded check reproduced that failure locally in 4 seconds. These measurements cover different machines and test sets.

## Slices

[Select the checks by changed file](https://github.com/rainerp-com/2rain-greenfield/commit/37fa78b7a030c68de78628b1ce39d47d0dadbfdc). Existing full CI jobs remain required.

## Controls

The selection test failed before the change. With the new step, six of 59 tests failed on the old gateway and inventory. After the fixes all 59 passed in 2.8 seconds locally. Adding the tour exposed the missing button. The picker test now verifies that only Review is offered before confirmation. The revised selection and rendered picker checks passed. All 67 focused tests passed in 3.3 seconds locally. No full CI test was removed.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870) checks the integrated tree at `37fa78b7a`.

## Test it yourself

Run `node --import tsx --test test/architecture/preflight.test.ts` to check selection, including files unrelated to these checks.

## Filed

The [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) retains the full verification requirement.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-GATEWAY-TENANT-PREFLIGHT-1","base":"833bf1ccc24affa311dd4fe8fb3c0adeedf507e6","head":"37fa78b7a030c68de78628b1ce39d47d0dadbfdc","changedPaths":["scripts/preflight.mjs","test/architecture/preflight.test.ts","test/unit/learn-tour.test.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
