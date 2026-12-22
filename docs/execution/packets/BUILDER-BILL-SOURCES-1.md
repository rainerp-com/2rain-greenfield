# BUILDER-BILL-SOURCES-1 — Save the supplier link and order price with a receipt payable

Status: Merged in [PR #322](https://github.com/rainerp-com/2rain-greenfield/pull/322) at `fe2d9131d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49627764444).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49605124327

## Claims

An owner can select the supplier link and unit price on the original request. The reviewer sees both names. Staff can use the saved bill for an internal comparison without supplying either input again.

## Decisions

Offer only readable sources and require the order to have its own stored currency. Commit both identifiers to the proposed posting rule, validate against the installed order and refuse a substitute rate. An older bill with no saved choices needs both explicit inputs for a locked check.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49602265911/job/152748679695) selected both roles, refused to drop them after preview or save, and read back the approved release. The saved five units at CAD 4 matched CAD 20 in a separate internal check.

## Controls

Band A. [Ten controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49602281176) cover storage, supplier and price identity, approval, confirmation, rate substitution, display, locked evaluation, a missing order currency and refusal to redirect the supplier through a generic link edit.

## Gates

Astra accepted `4089f32ab`. All 14 local checks, the signed-in PostgreSQL test, ten controls and full branch checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/document-match-customize.test.ts`.

## Filed

The comparison cannot issue the bill, consume receipt value or pay the supplier. Keep the refusal to expense linked stock. The approval of a design does not approve an individual invoice.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BILL-SOURCES-1","base":"b700a7747eff9ec86e4194aa0553a2501df0e5c1","head":"4089f32abe92d99ac07c0e9f5864380cfef1e656","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/posted-charge.ts","packages/canonical-model/src/posted-delivery.ts","packages/customization/src/apply/open-item-posting.ts","packages/customization/src/editable-charge.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/open-item-posting.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-BILL-SOURCES-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BUILDER-BILL-SOURCES-1.json","test/helpers/builder-incoming-match.ts","test/postgres/staff-receipt-payable.test.ts","test/unit/document-match-customize.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-delivery.ts","name":"receiptOrderFields"},{"path":"packages/customization/src/linked-document-draft.ts","name":"draftReceiptPayable"},{"path":"packages/customization/src/editable-charge.ts","name":"receiptPayableTerms"}]}
```
