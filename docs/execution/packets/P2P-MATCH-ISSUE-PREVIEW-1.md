# P2P-MATCH-ISSUE-PREVIEW-1 — Preview a delivery charge against issue and void

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49418189826

## Claims

A signed-in owner can price a supply plan and receive against its declared quantity. A proposed three-way match can identify the delivery cap and the issue and void operations of an open item.

## Decisions

Use the declared supply quantity when the request contains both a quantity and a rate. Retain the ambiguity check for ordinary receipts. Use distinct progress identities for the charge and the original delivery. Validate proposed roles without publishing a new progress rule or changing transition semantics.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49414342954) publishes five requested units at CAD 7 and receives them at CAD 4. A separate unit test examines the proposed issue and void bindings.

## Controls

Band A. [Seventeen controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49415992195) cover the declared quantity, grants, source, units, amount, cap, price, currency, progress identities and operations.

## Gates

Astra accepted `2bf659975`. All 14 local checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/document-match-customize.test.ts test/postgres/staff-booked-inflow.test.ts`.

## Filed

The proposal is an internal preview. Issuing or voiding a matched bill and its accounting entries remain separate work. The signed-in test supplies permission and accounting setup.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-ISSUE-PREVIEW-1","base":"aa57cd794f0e968647f946b0221336def39fa4c2","head":"2bf659975cc746b08c0b9873f082efa141562c87","changedPaths":["packages/canonical-model/src/index.ts","packages/canonical-model/src/posted-charge.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/P2P-MATCH-ISSUE-PREVIEW-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/staff-fresh-inflow.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-charge.ts","name":"previewPostedCharge"},{"path":"packages/customization/src/linked-document-draft.ts","name":"receiptLineSource"}]}
```
