# BUILDER-PROGRESS-CHOICE-1 — Name and publish a linked progress record from a signed-in plan

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

An owner can add a named progress record to a decimal plan. A second person approves the new record, unit, quantity cap and actions together.

## Decisions

Generate ordinary line tables and a lifecycle linked to the original line. Confirm counts the entered quantity in the same unit. Reopen releases it. Keep the plan projection independent from these confirmations.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49166017354) confirmed 2.000000001 against each plan and reopened both. The [progress test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49166021644) filled both remaining quantities and restored them with the generated configuration.

## Controls

[Two controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49166387512) switch the cap to another field or lose the selected record name. The staff test also removes the choice at both signed decisions.

## Gates

Astra accepted `9a3e911d1`. Eight focused checks passed. The staff test uses explicit test grants for the newly created types.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

Progress compares the entered unit to the source line. It does not verify the item base unit, enforce the source status, move stock or change the stock projection.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PROGRESS-CHOICE-1","base":"fd24182a1d30fffaae8191c8d4f375512afb6a36","head":"9a3e911d1327f05305b644cb620aeefb8d6ff337","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-PROGRESS-CHOICE-1.expected-red.json","test/helpers/planned-line-progress.ts","test/postgres/staff-stock-planning.test.ts","test/unit/progress-chain.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"requiredQuantity"}]}
```
