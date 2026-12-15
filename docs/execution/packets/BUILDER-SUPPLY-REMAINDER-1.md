# BUILDER-SUPPLY-REMAINDER-1 — Reduce open supply when the matched receipt posts

Status: Merged in [PR #313](https://github.com/rainerp-com/2rain-greenfield/pull/313) at `fa655e728`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458187526).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49357681965

## Claims

A signed-in owner can choose to deduct posted receipts from an existing supply plan. A hold leaves On order unchanged. On confirmation the received quantity moves to On hand exactly once.

## Decisions

Preserve the original supply figure, counted states and source fields on both stock lists. Derive the receipt operand from the released posting and its progress binding. Resolve and authorize the company-scoped receipt header and line queries. Require surface reader 114. Existing issue and return plans keep reader 113.

## Slices

The [signed-in staff cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49355229126/job/151887300064) published the plan and receipt. On order stayed at five through a hold and reopening. It fell to zero at confirmation while the source remained open. On hand rose to five, projected held at five and retry left both quantities unchanged. Revoking access to either receipt header or lines withheld the list.

## Controls

Band A. [Twelve controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49356392556) check the supply choice, state, aggregate direction, binding and reader. [Database controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49356402300) check source read authorization and quantities before and after confirmation.

## Gates

Astra accepted `68d8a169e`. All 14 preflight steps passed. The [existing stock planning suite](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49355229126/job/151887300094) also exercises issue and return.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-fresh-inflow.test.ts`.

## Filed

The stock list was observed through the signed-in web path. Staff commands and explicit grants supplied operational setup. This proves physical quantities only. Unit cost, supplier matching and accounting remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLY-REMAINDER-1","base":"95480e44c3dc194ec3e672eb2e291aa15b588542","head":"68d8a169eaf50ae0ae3333c9403f432ec7f3ea9c","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/item-flow.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/record-members.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/runtime/src/semantic-query-gateway.ts","test/evidence/BUILDER-SUPPLY-REMAINDER-1.expected-red.json","test/helpers/staff-fresh-inflow.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/item-flow.ts","name":"stockSettlementRead"},{"path":"test/helpers/staff-fresh-inflow.ts","name":"staffFreshInflow"}]}
```
