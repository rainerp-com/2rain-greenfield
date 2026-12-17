# BUILDER-RECORD-DRAFT-CONTEXT-1 — Limit prompt context to the selected tools

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49972063472

## Claims

The assistant omits unrelated choices from the drafting prompt and keeps the complete configuration for validation.

## Decisions

The local demo saved one pending draft. Neither approval nor activation was performed. The measured USD 0.84 covers that successful conversation alone.

## Slices

[Implementation at `04da6a8ae`](https://github.com/rainerp-com/2rain-greenfield/commit/04da6a8ae32cf955e45a7ed6528261a72d2a1e00). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49968309653).

## Controls

The unit checks include record and document requests. A scripted mixed request went from 377,561 to 232,718 estimated input tokens on the demo configuration.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49971293586) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49972063472) checks the integrated tree at `a6f856d14`.

## Test it yourself

Run `node --import tsx --test test/unit/customization-ai-draft-slice2.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECORD-DRAFT-CONTEXT-1","base":"d078c187020a6c28cd2dca8c4d7a1b452946a385","head":"04da6a8ae32cf955e45a7ed6528261a72d2a1e00","changedPaths":["packages/customization/src/ai-draft.ts","test/unit/customization-ai-draft-slice2.test.ts"],"symbols":[]}
```
