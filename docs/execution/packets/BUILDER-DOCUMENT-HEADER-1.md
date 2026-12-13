# BUILDER-DOCUMENT-HEADER-1 — Choose a separate required link on a document

Status: Merged in [PR #293](https://github.com/rainerp-com/2rain-greenfield/pull/293) at `a58286dd2`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162875132).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155630213

## Claims

The signed-in author can choose another required record link for a document, independent of any link on the lines. Only an eligible record type can be selected. Save and submission bind the placement. The original parent remains the stock location.

## Decisions

Use the existing record link and lookup controls. Reconstruct the authored choice during review. Require live access to both targets and carry the permission version even when only the extra header link was selected. Refuse ambiguous stock locations.

## Slices

The first unit test found a missing partner. A second red observed a Warehouse link used for stock when the signed terms named a different parent. Both now pass. The [staff run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49154256180) checked two independent approvals, stored party, location, item and rate, then verified open and terminal totals on the stock list. Staff operations used explicit test grants.

## Controls

The [five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49153856297) cover required placement, replay, signed labels, unreadable targets and stale access. The [sixth](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49154686292) substitutes the extra link for the reviewed stock location. Switching a valid header link to a valid line link invalidated both signed decisions.

## Gates

The [planning runner](BUILDER-PLAN-RUNNER-1.md) isolates the staff test under the original timeout. The integrated run above includes both changes.

Astra accepted `d38bd5ce0`. Four focused compiler and six web checks passed. The full run includes the signed-in publishing and stock tests.

## Test it yourself

Run `gh workflow run evidence.yml -f ref=d38bd5ce035bfba3581bb25e021ab8829b6bf6a5 -f mode=files -f files=test/postgres/staff-stock-planning.test.ts`.

## Filed

This proves linked records and exact rate storage. No pricing calculation, shipment, receipt or accounting depends on those links yet.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DOCUMENT-HEADER-1","base":"c040653b56d89b4525f442df591a82652ae66abb","head":"d38bd5ce035bfba3581bb25e021ab8829b6bf6a5","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DOCUMENT-HEADER-1.expected-red.json","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"linkedDocumentStock"}]}
```
