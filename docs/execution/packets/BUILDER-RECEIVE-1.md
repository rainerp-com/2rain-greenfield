# BUILDER-RECEIVE-1 — Publish a linked unpriced stock receipt from the signed-in Builder

Status: Merged in [PR #311](https://github.com/rainerp-com/2rain-greenfield/pull/311) at `a58fb3df2`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49439645080).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49328193456

## Claims

An owner can make a linked receipt. A separate approval releases it. Authorized staff can confirm an inflow at the selected line location and time without a cost or journal.

## Decisions

Use the chosen company record as the cost object. The document and its lines use ordinary links and required fields. Reuse the item validation on both writes. Read the UTC instant from the company-calendar field for the v4 posting time. Mark ready freezes the draft. Only the stock operation can advance it to Received.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49325891690/job/151781722402) published the source and the receipt separately. The owner needed source read access. Changing the stock option invalidated both signed decisions. Staff corrected four to five. A zero or mismatched unit failed. A separate permission and confirmation allowed five units into stock. Replay preserved the one unpriced movement. The received line refused an edit.

## Controls

Band A. [Ten controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49321142036) cover signed forms, replay, the date-time consumer, unit rule, stock direction, absent cost, approval and freeze. [One database control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49326051042) removes the receipt option from otherwise eligible plans.

## Gates

Astra accepted `b4d3031b0`. All 14 local checks passed. PostgreSQL shard 89 runs the receipt proof separately from the two existing stock planning cases.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-fresh-inflow.test.ts`.

## Filed

The owner uses signed-in forms. The staff test invokes the authenticated operations directly with fixture grants and an independent approver. This route adds unpriced stock before accounting enrollment. It does not apply the receipt to an order quantity, value stock or create a payable.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RECEIVE-1","base":"7c3f47fcbb6203e05ee445e5d66ac7cfe5fae318","head":"b4d3031b04f274d5b54dee50aec3a609a4a4df8f","changedPaths":[".github/workflows/ci.yml","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","package.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/apply/item-flow.ts","packages/customization/src/apply/lifecycle-receive.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-RECEIVE-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-fresh-inflow.ts","test/postgres/staff-fresh-inflow.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/apply/lifecycle-receive.ts","name":"receiveLifecycleStock"},{"path":"packages/customization/src/apply/item-flow.ts","name":"requireBaseQuantity"}]}
```
