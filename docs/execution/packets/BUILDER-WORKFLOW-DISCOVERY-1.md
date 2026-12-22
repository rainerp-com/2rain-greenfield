# BUILDER-WORKFLOW-DISCOVERY-1 — Draft around an existing linked workflow

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

The assistant can discover supported operations when another operation uses a linked step that the workflow editor cannot describe.

## Decisions

An explicit request for unsupported inputs still fails. There is no new authoring exception.

## Slices

[Implementation at `d078c1870`](https://github.com/rainerp-com/2rain-greenfield/commit/d078c187020a6c28cd2dca8c4d7a1b452946a385). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49968309653).

## Controls

The linked fixture failed before the correction. The test checks that the linked operation exists and the supported choices remain available.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/unit/linked-step.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-WORKFLOW-DISCOVERY-1","base":"0e963cb6a47154222439cc092af45d10b4554989","head":"d078c187020a6c28cd2dca8c4d7a1b452946a385","changedPaths":["packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/workflow-sdk.ts","test/unit/linked-step.test.ts"],"symbols":[]}
```
