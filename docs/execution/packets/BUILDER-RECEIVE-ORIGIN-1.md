# BUILDER-RECEIVE-ORIGIN-1 — Hold a receipt against a matching source line

Status: Merged in [PR #312](https://github.com/rainerp-com/2rain-greenfield/pull/312) at `60380a830`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49448139465).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49352860204

## Claims

A signed-in owner can connect each receipt line to a source line. The source header, item, unit and remaining quantity must match before staff can mark it ready.

## Decisions

Use the existing progress allocation transaction with an optional reference match. Verify all source parents and referenced records under the existing locks. The ready state holds the quantity. Reopening releases it. Only a confirmed receipt can make it final. Reader 124 checks the binding.

## Slices

Both [staff cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49345243361/job/151851366898) passed. On a five-unit request a different parent or item, six units and an extra one after a full hold all failed. Reopening released the hold. Staff posted five once and could not reuse the source quantity.

## Controls

Band A. [Ten compiler and UI controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49346011911) cover reader, storage, binding, duplicate allowance and signed choices. [Database controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49347069512) cover source and item comparisons and original line reads. [Three further checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49351857707) reject a rate, ambiguous decimals and a disagreement with the planned quantity.

## Gates

Astra accepted `95480e44c`. All 14 local checks passed. Both schema snapshots were regenerated against the migration stream.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-fresh-inflow.test.ts`.

## Filed

The selected custom source has an unambiguous quantity and a required Unit code. The hold counts against the source, not against physical inventory. Posting is unpriced. Updating the on-order report and connecting the supplier bill remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECEIVE-ORIGIN-1","base":"b4d3031b04f274d5b54dee50aec3a609a4a4df8f","head":"95480e44c3dc194ec3e672eb2e291aa15b588542","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","db/migrations/0167_progress_reference_match.sql","db/schema.snapshot.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/progress-schema.ts","packages/canonical-model/src/progress.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/record-members.ts","packages/compiler/src/document-posting-admission.ts","packages/customization/src/apply/lifecycle-receive.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/progress.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BUILDER-RECEIVE-ORIGIN-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BUILDER-RECEIVE-ORIGIN-1.json","test/helpers/staff-fresh-inflow.ts","test/postgres/staff-fresh-inflow.test.ts","test/unit/customization.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"receiptLineSource"},{"path":"packages/canonical-model/src/progress.ts","name":"bindProgress"}]}
```
