# BUILDER-LINE-MONEY-1 — Choose monetary columns on a signed-in document

Status: Merged in [PR #294](https://github.com/rainerp-com/2rain-greenfield/pull/294) at `b41f38b5a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49178881319).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162657425

## Claims

A signed-in author can add money columns backed by one required currency on the document. Unitless decimals stay separate. The billing chooser can map a monetary field into an invoice action.

## Decisions

Use the existing money declaration with a stored currency reached through the parent link. Show the shared currency before saving and publishing. Replay the same signed choice during both decisions.

## Slices

The [initial database test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49160715004) stored CAD and USD on separate plans. The [stronger test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162180882) enters amounts different from quantity times rate. The compiler test reads back the selected customer, currency and charge from the compiled invoice action.

## Controls

[Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162175091) remove the currency, substitute a fixed currency or hide the requirement from preview. The signed forms also reject changing the monetary format after preview.

## Gates

Astra accepted `b13a96ce2`. Four focused tests and TypeScript passed. The signed database test reads the amount and currency back from the linked rows.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="signed-in money columns" test/unit/customization.test.ts`.

## Filed

The test supplies an invoice definition. No automatic multiplication, invoice issue, settlement or posting is claimed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-LINE-MONEY-1","base":"1996d0376084250ad15cf4fb9f7723d223745f39","head":"b13a96ce2a17594771f77b1f94a2931f174893a4","changedPaths":["apps/web/src/component-registry.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","test/evidence/BUILDER-LINE-MONEY-1.expected-red.json","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"}]}
```
