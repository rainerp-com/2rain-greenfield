# BUILDER-CHARGE-PRODUCT-1 — Require the billed product to agree with the receipt and request

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49491983327

## Claims

The owner can require a product link on each line of a new charge draft. The saved comparison and internal price check must agree on the same product as the receipt and its original request.

## Decisions

Offer only the readable product type from the selected priced receipt. Include the choice in both author decisions, preserve the original five members when omitted and reconstruct the new six-member proposal on review. Name direct links from lines to records in approval. Read the real link, independently of the description.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49488119516/job/152348729979) approved a linked product, compared the right product and withheld the comparison for a different one at the same unit and price. The internal check refused that line with no decision recorded. Another product could not increase the visible quantity on a selected line.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49488126369) cover visibility, target substitution, replay, approval, missing references, decisions, the selected product, siblings and the internal price check.

## Gates

Astra accepted `8779d5be5`. All 14 local checks, five targeted web and unit cases and the [stored bill regression](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49488119516/job/152348730028) passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts test/postgres/staff-stored-charge.test.ts`.

## Filed

Draft entry still allows mistakes. Only the comparison and internal check use this link. No issue, posting, payment or claims against prior bills.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-PRODUCT-1","base":"8428829ff5a8b90c32f8d447a4d3ba6597dde4ad","head":"8779d5be562235c48ef0160573dfa29891806518","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/editable-charge.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-charge-sources.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-CHARGE-PRODUCT-1.expected-red.json","test/helpers/staff-charge-design.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-save-charge.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftChargeRecord"},{"path":"packages/customization/src/editable-charge.ts","name":"editableChargeTerms"},{"path":"packages/postgres-provider/src/staff-charge-sources.ts","name":"staffChargeSources"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recordStoredChargePreview"}]}
```
