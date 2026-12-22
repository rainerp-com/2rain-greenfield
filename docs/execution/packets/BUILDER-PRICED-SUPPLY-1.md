# BUILDER-PRICED-SUPPLY-1 — Choose actual cost on signed receipts against supply

Status: Merged in [PR #315](https://github.com/rainerp-com/2rain-greenfield/pull/315) at `f9efe63e4`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49478221234).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49390416651

## Claims

An owner can add Unit cost and Currency to a new receipt against an open supply plan. Confirmation receives the quantity once and stores its actual value.

## Decisions

Offer the choice only for an eligible plan and the released cost dependencies. Reconstruct both required cost fields on signed replay. Bind the new choice to documentStock/v5 while leaving quantity-only receipts on v4. Disclose the actual price and currency labels separately on approval. Refuse a money column with an independent currency or a quantity as the price.

## Slices

The [three signed-in cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49367986995/job/151933001478) covered plain receipts, unpriced matching and the new actual-cost option. A separate test identity approved the owner designs. Confirmation reduced On order from five to zero, added five units on hand and stored the reviewed CAD 20 once. A retry left the same movement and a later attempt to reprice it failed.

## Controls

Band A. [Builder and compiler controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49372702919) cover cost and currency roles, paired inputs, approval terms, the choice and its limits. [Source authorization controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49368580538) separately cover availability and forced submission.

## Gates

Astra accepted `dd482c7bd`. All 14 local preflight steps passed. The declarative tests also compile two distinct pairs of labels that would read identically without quoting.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-fresh-inflow.test.ts`.

## Filed

The test uses supplied records, permission grants, an approval fixture and staff gateway commands. At this step companies using stock accounting could not post this type of receipt. The companion receipt accounting changes add it. The operational estimate, supplier bill, clearing and inventory journal remain separate.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PRICED-SUPPLY-1","base":"6f3ea8328a5f3a207d05239eabc6ef20185524fe","head":"dd482c7bd741b498238d38f41d3d9b423c8f2180","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/lifecycle-receive.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-PRICED-SUPPLY-1.expected-red.json","test/helpers/staff-fresh-inflow.ts","test/postgres/staff-fresh-inflow.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/apply/lifecycle-receive.ts","name":"receiveLifecycleStock"},{"path":"test/helpers/staff-fresh-inflow.ts","name":"staffFreshInflow"}]}
```
