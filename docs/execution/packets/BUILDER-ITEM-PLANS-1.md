# BUILDER-ITEM-PLANS-1 — Plan supply and demand on owner-defined documents

Status: Merged in [PR #293](https://github.com/rainerp-com/2rain-greenfield/pull/293) at `a58286dd2`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162875132).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155630213

## Claims

An author can select incoming or outgoing planning on a linked document with an Item reference and a named number. Opening adds the quantity to On order or Committed. Draft and terminal records contribute nothing.

## Decisions

Keep each planning direction exclusive of a stock withdrawal. Derive the links, amount and states on the server. Validate each proposal against the active release and bind its direction to both staff decisions. Use the existing lifecycle, item flow and stock list.

## Slices

The initial test could not compile both proposals. The compiler now reports two distinct open-line flows. The [first staff run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49150062668) published both through separate approvals. The [live list test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49151057783) created both records under explicit grants and read the selected Item through staff entry. Projected moved from 0 to 10 to 4 to 10 to 0 as supply and demand opened, demand was cancelled and supply closed.

## Controls

The [five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49150417229) change the direction, lifecycle state, quantity, signed choice or approval measure independently. Substitution at save or submission is refused.

## Gates

The [planning runner](BUILDER-PLAN-RUNNER-1.md) isolates the staff test under the original timeout. The integrated run above includes both changes.

Astra accepted `030d553ba`. TypeScript, web and compiler tests passed. The integrated run includes PostgreSQL, the signed-in forms and the existing stock confirmation path.

## Test it yourself

Run `gh workflow run evidence.yml -f ref=030d553ba9a3dd83916ef897976f8182a317bb56 -f mode=files -f files=test/postgres/staff-stock-planning.test.ts`.

## Filed

Planning counts the full quantity. It creates no reservation, movement, invoice or accounting entry. The tests grant the new permissions explicitly.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ITEM-PLANS-1","base":"810e07e52e8f38aa1aea5339f4ee8799c364f6c8","head":"030d553ba9a3dd83916ef897976f8182a317bb56","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-ITEM-PLANS-1.expected-red.json","test/helpers/staff-document-stock.ts","test/helpers/staff-preview-client.ts","test/postgres/staff-field-preview.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"}]}
```
