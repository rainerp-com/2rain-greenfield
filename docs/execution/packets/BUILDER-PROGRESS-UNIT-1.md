# BUILDER-PROGRESS-UNIT-1 — Require positive quantities in the linked item’s base unit

Status: Merged in [PR #307](https://github.com/rainerp-com/2rain-greenfield/pull/307) at `ce29cc27c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49370173489).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49279606968

## Claims

A signed-in owner can require a positive planned quantity in the unit used by the chosen item. The constraint applies when staff add or edit a line.

## Decisions

Build the validation from the selected item link, quantity and unit. Keep the option off on existing plans. Use the normal preview and approval process and reuse the generated rule on repeat application.

## Slices

Both [staff cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49275253187/job/151603736494) passed. A plan for an item counted in EA refused BOX on creation and edit. Zero failed. A positive quantity change in EA succeeded.

## Controls

Band B. [Seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49275265499) cover the signed choice and the generated checks.

## Gates

Astra accepted `2ed271a76`. All 14 local preflight steps and the full branch run passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

This option checks the plan. It does not convert between units or create a stock receipt.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PROGRESS-UNIT-1","base":"a87ed29a9a9dbbdc3e24fefac0e1f9d36202a795","head":"2ed271a76d96db9fa180b552a1d1b235d88238b8","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/item-flow.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-PROGRESS-UNIT-1.expected-red.json","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/apply/item-flow.ts","name":"declareItemFlow"},{"path":"packages/customization/src/item-flow.ts","name":"DeclareItemFlowSchema"}]}
```
