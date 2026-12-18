# BUILDER-RECORD-DRAFT-CONTEXT-1 — Limit prompt context to the selected tools

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

The assistant omits unrelated choices from the drafting prompt and keeps the complete configuration for validation.

## Decisions

The local demo saved one pending draft. Neither approval nor activation was performed. The measured USD 0.84 covers that successful conversation alone.

## Slices

[Implementation at `e7665eb18`](https://github.com/rainerp-com/2rain-greenfield/commit/e7665eb18f4d30bf47e5798cf7ce328bd6880fd7). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211).

## Controls

The [first matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49972063472/job/154032663525) exposed a test that still required the whole catalog. The new assertion checks the complete record prompt and rejects the whole catalog. All 74 focused tests passed locally, including document requests. A scripted mixed request went from 377,561 to 232,718 estimated input tokens on the demo configuration.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/unit/customization-two-stage-draft.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECORD-DRAFT-CONTEXT-1","base":"d078c187020a6c28cd2dca8c4d7a1b452946a385","head":"e7665eb18f4d30bf47e5798cf7ce328bd6880fd7","changedPaths":["packages/customization/src/ai-draft.ts","test/unit/customization-ai-draft-slice2.test.ts","test/unit/customization-two-stage-draft.test.ts"],"symbols":[]}
```
