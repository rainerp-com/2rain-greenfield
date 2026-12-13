# BUILDER-RESUME-1 — Resume an approved field change after storage has committed

Status: Focused PostgreSQL proof passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

An interruption before the verifier starts leaves the old release live. The original approval resumes using the completed storage work. An equivalent proposal cannot claim it.

## Decisions

Keep the original uninterrupted test and exercise interruption on a fresh database. Use the test fixture to interrupt verifier creation. No production listener receives additional privileges.

## Slices

After storage commits, the test observes the physical pointer, the verified generation, receipts and the signed-in record. The alternate attempt leaves the physical pointer untouched. Only retrying the approved proposal activates the field.

## Controls

The physical pointer includes row identity and version. The test requires no swap or verification receipt after both the interruption and rejected alternate. Completion requires the original attempt, staging receipt, coordinator and generation with a single increment of the live fence.

## Gates

Astra accepted `607a39d85`. The interrupted case passed locally in 392 seconds. Focused lint, formatting and TypeScript passed. Both variants are included in hosted CI.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='the approved field resumes' test/postgres/staff-field-preview.test.ts`.

## Filed

A test passkey signs the decision. The restricted pilot writer, signed rollback and a complete document from blank remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESUME-1","base":"33bfc0dd55d268a22abeaed97e3aad8855ab7e5e","head":"607a39d85f3058715121a9e7c2c3f4f2222dc0c7","changedPaths":["test/helpers/staff-browser-fixture.ts","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"test/helpers/staff-browser-fixture.ts","name":"withStaffBrowser"},{"path":"test/postgres/staff-field-preview.test.ts","name":"publishStaffField"}]}
```
