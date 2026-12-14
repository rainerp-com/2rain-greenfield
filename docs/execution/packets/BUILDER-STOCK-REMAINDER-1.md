# BUILDER-STOCK-REMAINDER-1 — Count only unfulfilled demand on stock lists

Status: Merged in [PR #296](https://github.com/rainerp-com/2rain-greenfield/pull/296) at `27f8f4757`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49195903799).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49191223861

## Claims

On a newly published plan that combines demand and a stock action, confirmation reduces the commitment against the original line. A confirmed full return restores it while the plan stays open. Closing the plan clears any remaining commitment.

## Decisions

Use the stock action selected on these lines. Require the same quantity, item and parent, and pin the issue and return definitions to the active release. Count confirmed issues once and floor each line at zero. Authorize all three additional reads. Withhold the calculation under live row narrowing because the correlated reads cannot apply those filters. Require surface reader 113 only when the new operand is present.

## Slices

The [signed-in PostgreSQL test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188364766) checks 20 on hand, 17 committed and 3 projected before confirmation. Issuing 17 gives 3, 0 and 3. A pending return leaves those quantities in place. Confirmation restores 20, 17 and 3. Closing gives 20, 0 and 20. The installed billing case still settles CAD 33.06.

## Controls

[Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188400252) cover the chosen source, the reader version, an early issue, an early return, ignoring a confirmed return and allowing a narrowed read. Each missing stock permission separately hides the item and the totals.

## Gates

Astra accepted `d130409db`. All eight controls passed. An initial integration run flagged the name of the local dependent query. The corrected gateway passed 52 tests with the original check intact. Preflight passed all 14 steps. The focused suite exercised the registered lists and the separate payment scenario.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

Previously published plans keep their original behavior. Recreate a stale preview before submission. This test proves one fully issued and returned line. Partial stock movements, same-item sibling lines, costing and the two commercial cycles from blank remain separate evidence.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-REMAINDER-1","base":"8c9413bedc827f54225b2707ae7e111be1a94432","head":"d130409db8902cf9b8ae5857cf2bc2934e64b566","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/list-declaration.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/item-flow.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/runtime/src/list-behavior/figures.ts","packages/runtime/src/semantic-query-gateway.ts","test/evidence/BUILDER-DEMAND-ISSUE-1.expected-red.json","test/evidence/BUILDER-STOCK-REMAINDER-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BUILDER-STOCK-REMAINDER-1.json","test/helpers/staff-document-stock.ts","test/postgres/builder-line-billing.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts","test/unit/item-flow-customize.test.ts"],"symbols":[{"path":"packages/customization/src/apply/item-flow.ts","name":"declareItemFlow"},{"path":"packages/canonical-model/src/item-flow.ts","name":"stockSettlementRead"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"figureStockTotalSql"}]}
```
