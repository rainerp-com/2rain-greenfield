# BUILDER-SAVE-1 — Save the reviewed staff field as a proposal

Status: Browser and database proof complete. Integrated CI pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49067562382

## Claims

1. A staff host configured with a draft writer offers Save draft for an optional text field after preview. Without the writer, the Builder remains preview-only.
2. The save reconstructs the field on the server and checks its exact reviewed label and record context. The current release, staff session and grant are required. Retrying across two hosts reuses the same saved proposal.
3. A successful save does not approve, activate or change the live record.

## Decisions

- Keep an explicit submit separate from Preview. The server checks the form, finishes the authorized page reads and avoids an automatic retry of the write.
- The ERP accepts only the draft method. The two local HTTPS listeners share a writer in this proof. No deployment was configured. The default pilot launcher still has no writer.
- The policy version and record revision are checked at the page snapshot. The service checks the release generation again under lock. A late refusal after staging can leave an unreferenced candidate.

## Slices

- In a signed-in session, preview a field, save for review and return to the original unchanged record.

## Controls

- [Both mutation controls passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49064935796). A changed review token and a different field label are refused independently.

## Gates

- [The first combined run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49064939078) caught one missing entry in the shell button inventory. At 59587a54e all eight tour tests pass locally with the Save draft button counted. The [hosted Chromium journey](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49065890638) also passed.

- The PostgreSQL test checked the proposed revision, staff identity, unchanged active pointer, failed requests and retry on the second ERP instance. TypeScript, lint, formatting and message checks passed. The full run above targets 3fdae67c5.
- The additional Chromium journey passed locally at d98a59c3d. A passkey sign-in reached the Builder, saved one proposal, returned to the live record and saw the original fields. GET and Preview each used three transactions and 26 statements. Astra passed the combined diff in a static read.

## Test it yourself

With Docker and the project browser installed, run `node --import tsx test/helpers/staff-browser-journey.ts`. For the persisted data checks run `node --import tsx --test --test-name-pattern='staff save records' test/postgres/staff-field-preview.test.ts`.

## Filed

- Requires the draft authorization and release-generation checks before integration. A restricted deployment path, preparation for approval, signed-in activation and rollback remain open. The current proof covers one field on a supplied type.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SAVE-1","base":"c18d20327b36341acc4bf576a8ce33067dd0a405","head":"d98a59c3d19062b23939f651bc1b239094915372","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-SAVE-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/helpers/staff-browser-journey.ts","test/helpers/staff-builder-preview.ts","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffFieldPreview"},{"path":"apps/web/src/surface-runtime.ts","name":"renderSurfaceRuntimeWithDataInContext"},{"path":"apps/web/src/app-server.ts","name":"handleRequest"},{"path":"test/helpers/staff-builder-preview.ts","name":"previewJourney"},{"path":"apps/web/src/component-registry.ts","name":"renderFieldPreview"}]}
```
