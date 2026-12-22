# BUILDER-LINE-REFERENCE-1 — Pick a readable record type and require its link on each new line

Status: Merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292) at `99370c0f7`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155591585).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49136254820

## Claims

The signed-in author can choose an independent target for a required reference on each line. Existing parent choices stay separate. Removing access before the save or submission reaches the writer prevents that decision.

## Decisions

Offer only live, independently readable targets. Rebuild the proposal from label and target. Bind the preview to the observed access policy and recheck its version inside the author transaction, including reuse. Publication still requires another reviewer.

## Slices

The [hosted staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49133687274) removed and restored Item access between requests and again between the last web check and each decision. After publication the owner selected a Location and an Item through separate picker searches. The test reopened the document and checked both persisted relationships.

## Controls

The [line controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49132753692) and [policy controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49133775194) alter the reference source, target, form data or writer checks. See [the manifest](../../../test/evidence/BUILDER-LINE-REFERENCE-1.expected-red.json).

## Gates

Astra accepted `0804242e7`. The linked full run includes the stock choice. The author must be able to read both targets.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-field-preview.test.ts`.

## Filed

This covers one independent required line link and explicit test grants. The owner still needs to configure the commercial actions and posting rules.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-LINE-REFERENCE-1","base":"82c5b3b5ee86f3127da39738fa155d3e1c439941","head":"0804242e7e1ae59cae0f80524a1c9164ca935447","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DRAFT-1.expected-red.json","test/evidence/BUILDER-LINE-REFERENCE-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"staffLineReferenceTargets"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"checkStaffAuthor"}]}
```
