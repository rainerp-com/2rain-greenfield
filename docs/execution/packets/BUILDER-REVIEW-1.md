# BUILDER-REVIEW-1 — Submit a saved field for separate staff review

Status: Local service proof passed. Hosted checks pending. Depends on [PR #285](https://github.com/rainerp-com/2rain-greenfield/pull/285).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49069202911

## Claims

1. The submitting staff member must hold the current author grant and be the sole author of the saved visual Builder field. The workspace, pointer, release and fence must still match.
2. The candidate is reproduced and verified before a reviewer sees the exact saved diff. The staff transaction checks the session, grant and ownership again before recording the preparation.
3. A successful retry returns the same preparation. Submission creates no approval, activation attempt or new live field.

## Decisions

- Share the storage transition and receipt implementation with the existing approval path. Keep approval out of the staff submission method.
- Astra identified an interruption after staging and distinct patches compiling to the same release. The service now refuses an unfinished generation, an ambiguous candidate and a later equivalent draft on a submitted release. Recovery remains open.
- Verification writes probe records in the same environment and archives them. The test preserves every original Location row version and refuses any additional active Location. Earlier assertions for preview, save and retry still compare the entire table.

## Slices

- The two signed-in test listeners share a draft writer. The test fixture then submits that field through the service using the staff session. The pilot has no submission button yet.

## Controls

- [Mutation checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49069105509) exercise another author, a stale generation and a second equivalent payload. The local manifest check resolved all 2,801 entries.

## Gates

- PostgreSQL passed at e1d914c5c. It checked the actual staff decision terms, including both digests, author, field and release. It refused another author, stale pointer, release and fence, a later alias and a revoked retry. Type checking, lint and formatting passed. The final control change reordered the two entry refusals to keep the existing missing-preview control unique.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='staff save records' test/postgres/staff-field-preview.test.ts` with Docker running.

## Filed

- Prove an interruption between staging and submission and provide recovery. The alias guard covers the serialized service writer. Direct database calls outside that writer still need a durable binding or equivalent protection before pilot exposure. Verify separate human approval, storage execution, activation and rollback in the signed-in pilot.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REVIEW-1","base":"59587a54e311a963dbc95135cee3e1013d9b5dd7","head":"e3453cbf24e4b5a9ebd8b053c014f18342b695f9","changedPaths":["packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/customization-service.ts","test/evidence/BUILDER-REVIEW-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"insertModuleReleasePreparation"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"}]}
```
