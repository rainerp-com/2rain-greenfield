# BUILDER-FIELD-TYPES-1 — Keep the field type from preview through submission

Status: Full hosted matrix passed at 860870754. Merged via [PR #290](https://github.com/rainerp-com/2rain-greenfield/pull/290) at `86fc04042`.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49109061270

## Claims

An authorized staff member can choose optional text, a whole number, a date or a yes-or-no field from a record with a Builder. The preview and the forms for saving and requesting review use that selection. Existing text forms remain valid.

## Decisions

Use the existing addField operation. A single list of choices excludes kinds that need extra settings. The approved content is the server-built patch including the selected type. A changed choice requires a fresh preview.

## Slices

The focused rendering tests exercised all four choices and both submission forms. A local PostgreSQL test previewed all four and found no stored changes. The cross-host save test observed one saved draft and refused a type change after preview. The interrupted publication test also checks the actual active field kind against the saved proposal. The [hosted test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49109061270/job/151064511685) confirmed a whole number after retry. On a slower local run, the signed-in page returned HTTP 401 after the interruption. Four other local tests passed. No session policy was changed.

## Controls

[All five controls passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49104001649) on the implementation commit. They exercise the selected option, record preview, both forms and the proposed field type.

## Gates

Astra accepted `57f922674`. Astra accepted the source at 33f34610f and the integrated changes. Both trees contain identical authoring changes. The [first hosted run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49105053557/job/151051753062) passed staff preview, draft, staging and text activation before the job timed out. Astra accepted the [balanced suites](ADVANCEMENT-BALANCE-1.md) integration at `860870754`. The linked full run includes the database and browser suites.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-field-preview.test.ts`.

## Filed

The signed-in test host provides the writer. A restricted pilot writer and signed rollback remain open. This change adds no new record types or accounting rules.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-FIELD-TYPES-1","base":"9ac01fe4ea56c4befba141d5c35d0bd3f4b77527","head":"57f922674792dc7ee3ce6ad0688379aaab38223e","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-FIELD-TYPES-1.expected-red.json","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/canonical-model/src/record-members.ts","name":"isStaffFieldType"},{"path":"apps/web/src/component-registry.ts","name":"renderFieldPreview"},{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffFieldPreview"}]}
```
