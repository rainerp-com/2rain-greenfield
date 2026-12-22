# BUILDER-FRACTIONAL-1 — Choose a required decimal quantity on a plan

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

The primary line field on a signed-in plan can hold nine fractional places and twenty whole digits. An author can bind the same quantity to a progress rule.

## Decisions

Keep the optional field menu unchanged. The line choice uses the stock engine precision and a required field so a later confirmation can read the quantity.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49164424832) stored 10.75 incoming and 6.125 outgoing. The stock list projected 4.625. A unit test also bound a stored cap to each line.

## Controls

[Two controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49164429322) narrow the precision or hide that the value is required. The signed decisions reject changing a decimal to a whole number.

## Gates

Astra accepted `41177a625`. TypeScript and the focused unit and surface tests passed.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="fractional plan quantities" test/unit/progress-chain.test.ts`.

## Filed

An open plan counts its entire quantity until it closes or is cancelled. It does not post stock.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-FRACTIONAL-1","base":"fa1735348a936e4ffa0e5b756c1f8f9854132df5","head":"41177a625b83b5d25fcc2278a89b7f0a819f3488","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-FRACTIONAL-1.expected-red.json","test/postgres/staff-stock-planning.test.ts","test/unit/progress-chain.test.ts"],"symbols":[{"path":"packages/canonical-model/src/record-members.ts","name":"isStaffLineValueType"}]}
```
