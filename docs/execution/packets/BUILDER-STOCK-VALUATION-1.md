# BUILDER-STOCK-VALUATION-1 — Choose moving average cost on a stock action

Status: Merged in [PR #292](https://github.com/rainerp-com/2rain-greenfield/pull/292) at `99370c0f7`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155591585).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148476954

## Claims

The owner may keep a linked document independent of stock, require a confirmed quantity-only issue or explicitly choose moving average cost. A published issue and its matching return use the same method.

## Decisions

Use the existing document stock operations and compiler cost sources. Each query must have an active read permission on its own source. A change of method is a new proposal. The live operator still needs the required access at posting time. The original quantity-only path stays available without cost inputs.

## Slices

The first compiler test stopped at the old refusal for costed stock. Both configurations now compile. [The signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49140071190) previewed valuation, rejected a method change at save and submission, and published the quantity-only variant. The integrated test adds a second publication after recovery.

## Controls

[Six checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49140143268) caught altered operations, missing dependencies and mismatched decisions. Astra found an active list whose permission could be retired. The new refusal failed before the correction. [Three more controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148093302) cover retired, wrong-action and unrelated permissions.

## Gates

Astra accepted `0538cf9f6`. The initial discovery runs exposed outdated expectations. The fabrication probe now compiles the valued action separately, keeping the quantity-only path. The service example still refuses a lifecycle moved by another action.

## Test it yourself

Run `node --import tsx --test test/unit/line-stock-customize.test.ts`.

## Filed

The signed-in form exposes the method. The separate AI draft defaults to quantity only. A return definition is present but drafting a return and reporting actual cost totals remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-VALUATION-1","base":"b1a699d2e514353934e0abf9141106b424f21ad2","head":"0538cf9f66a7f815f942d4e502397c859d622882","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","docs/execution/ledger.md","docs/execution/packets/BUILDER-DOCUMENT-ENTRY-1.md","docs/execution/packets/POSTING-RUNNER-1.md","docs/execution/review-log.md","packages/compiler/src/document-stock-dependencies.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-STOCK-VALUATION-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/helpers/staff-document-stock.ts","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/handyman-discovery.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"packages/customization/src/line-stock.ts","name":"hasStockCostInputs"},{"path":"packages/customization/src/linked-document-draft.ts","name":"linkedDocumentStock"}]}
```
