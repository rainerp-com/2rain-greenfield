# BUILDER-DOCUMENT-ISSUE-1 — Confirm stock against an owner-designed document

Status: Merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292) at `99370c0f7`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155591585).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148476954

## Claims

After independent approval the signed-in author saves a document with its own line Item, quantity and Location. A staff session can prepare a slip and confirm its exact contents through the active release.

## Decisions

The test submits signed-in forms for the document and uses the staff gateway for the stock operation. Opening stock uses a posted adjustment. Approval uses a separate issuer connection. No direct write seeds movement or balance rows. The owner receives explicit grants for the document and the slip.

## Slices

[The quantity-only run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49141682106) posted 20 units, prepared the slip and checked 20 remained. Confirmation left 3. A separate read verified movements of +20 and −17 for that item and location.

## Controls

The real gateway [refused the adjustment](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49137791490) without confirmation and [refused the issue](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49139329616) without a separate approval issuer. The test now supplies each through its normal path. The combined test checks the selected method and the presence of cost review columns.

## Gates

Astra accepted `0538cf9f6`. Local type checking passed. [All six checks on the combined runner](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148476954/job/151189756778) passed, including both publication journeys. The focused file runner had exceeded its 18-minute limit. The integrated test also exercises a valued document after recovery with an opening adjustment that has no purchase cost.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-field-preview.test.ts`.

## Filed

This is a staff gateway proof with test grants. It does not exercise a browser click on the confirmation dialog. The opening stock has no price. Funded cost, sales or purchase accounting, automatic grant setup and both complete workflows from blank remain separate.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DOCUMENT-ISSUE-1","base":"b1a699d2e514353934e0abf9141106b424f21ad2","head":"0538cf9f66a7f815f942d4e502397c859d622882","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","docs/execution/ledger.md","docs/execution/packets/BUILDER-DOCUMENT-ENTRY-1.md","docs/execution/packets/POSTING-RUNNER-1.md","docs/execution/review-log.md","packages/compiler/src/document-stock-dependencies.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-STOCK-VALUATION-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/helpers/staff-document-stock.ts","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/handyman-discovery.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"test/helpers/staff-document-stock.ts","name":"issueFromStaffDocument"},{"path":"test/postgres/staff-field-preview.test.ts","name":"publishLinkedDocument"}]}
```
