# BUILDER-STOCK-CHOICE-1 — Choose a stock action while designing a linked document

Status: Merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292) at `99370c0f7`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155591585).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49136254820

## Claims

On an eligible preview the signed-in author can explicitly choose Take from stock. An ordinary document stays independent of stock. Approval of the stock proposal publishes a quantity-only issue action that requires human confirmation.

## Decisions

Use the existing line stock declaration with one line Item reference, one header Location and the selected whole-number quantity in base units. The server derives the operation, permission and field identifiers. Staff replay compares the entire persisted bundle. Publication does not grant stock permissions.

## Slices

The [staff run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49134465356/job/151144973619) recorded five passing tests and exit status zero. Its job exceeded the 18-minute time limit by four seconds. The test removed the choice at each decision, checked the stored proposal and inspected the activated operations and generated documents. The test then saved and reopened an entry in the new document.

## Controls

[Four discriminating changes](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135297942) removed the action or weakened reconstruction and form transport. See [the manifest](../../../test/evidence/BUILDER-STOCK-CHOICE-1.expected-red.json).

## Gates

Astra accepted `32299fc88`. The linked full run passed on `32299fc88`. The first combined run stopped on a PostgreSQL deadlock. The new [combined run](BUILDER-DOCUMENT-ISSUE-1.md) includes the shipment and valuation changes.

## Test it yourself

Run `node --import tsx --test test/unit/customization.test.ts apps/web/test/surface-runtime-contract.test.ts`.

## Filed

The [staff issue test](BUILDER-DOCUMENT-ISSUE-1.md) checks the later movement. The return definition is generated, but preparing a return is outside this choice. The action does not post journals or implement a commercial order.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-CHOICE-1","base":"0804242e7e1ae59cae0f80524a1c9164ca935447","head":"32299fc883d135b642d4ae60d544f17cd064e48f","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-STOCK-CHOICE-1.expected-red.json","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"linkedDocumentStock"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"}]}
```
