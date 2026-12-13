# BUILDER-REVIEW-1 — Submit a saved field for separate staff review

Status: Local service proof passed. Hosted checks pending. Depends on [PR #285](https://github.com/rainerp-com/2rain-greenfield/pull/285).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49075255832

## Claims

1. The submitting staff member must hold the current author grant and be the sole author of the saved visual Builder field. The workspace, pointer, release and fence must still match.
2. The candidate is reproduced and verified before a reviewer sees the exact saved diff. The staff transaction checks the session, grant and ownership again before recording the preparation.
3. A successful retry returns the same preparation. Submission creates no approval, activation attempt or new live field.

## Decisions

- Share the storage transition and receipt implementation with the existing approval path. Keep approval out of the staff submission method.
- Astra identified an interruption after staging and distinct patches compiling to the same release. The service now refuses an unfinished generation, an ambiguous candidate and a later equivalent draft on a submitted release. Recovery remains open.
- Verification writes probe records in the same environment and archives them. The test preserves every original Location row version and refuses any additional active Location. Earlier assertions for preview, save and retry still compare the entire table.

## Slices

The staff session can prepare the exact saved change. The submitted patch identity survives later inserts through the SQL proposal function. A second proposal for the same release or an upgrade makes the candidate unavailable for a new decision. The separate submission packet covers the signed form and activation.

## Controls

- [Author, generation and duplicate payload](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49069105509).
- [Direct database alias, later upgrade and interrupted staging](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49072394189).

## Gates

Local PostgreSQL tests verified the persisted terms, repeat submission, permission withdrawal and interruption. [Schema replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49072333610) generated the snapshot for migration 0163.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='staff save records|a cut after staging' test/postgres/staff-field-preview.test.ts` with Docker running.

## Filed

Interrupted staging refuses another attempt. Recovery still needs a supported path. Before exposing this writer in the pilot, resolve a generated search column mismatch seen when staging different text fields on the same table. The tests use isolated databases.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REVIEW-1","base":"59587a54e311a963dbc95135cee3e1013d9b5dd7","head":"7130518eb56e847ebbfacb986d660915abadb00a","changedPaths":["db/migrations/0163_staff_review_patch_scope.sql","db/schema.snapshot.json","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/customization-service.ts","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"insertModuleReleasePreparation"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"}]}
```
