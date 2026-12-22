# BUILDER-CHARGE-SOURCES-1 — Compare saved receipt and charge prices while signed in

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49468602226

## Claims

A person viewing a saved charge can inspect the requested quantity, receipt cost and billed price on the selected line.

## Decisions

Only use the current signed-in snapshot. Confirm the active release and resolve the stored roles. Read the charge, request and receipt headers and lines through their registered queries for one company. Check the account, item, request and parent links. Never run the internal evaluation on a page read.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49463351624) displayed five requested units, a CAD 4 receipt and a CAD 5 charge. The comparison disappeared when receipt access was withdrawn or the charge named a different account. With two lines it displayed only the chosen line.

## Controls

Band A. [Display controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49461810550) cover roles, precision, currency, text and wording. [Database controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49464331663) cover the account, receipt header access and line selection.

## Gates

Astra accepted `963ce81a3`. All 14 local checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The page shows saved values. A receipt can still be a draft. It neither checks the journal nor decides a hold, settlement or issue. Ambiguous role choices are withheld.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-SOURCES-1","base":"bf1648874254bdfde514a1e2ab5494cb5333e96a","head":"963ce81a3037d64313104c640985d7f45efa8544","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/editable-charge.ts","packages/customization/src/index.ts","packages/postgres-provider/src/staff-charge-sources.ts","test/evidence/BUILDER-CHARGE-CHECK-1.expected-red.json","test/evidence/BUILDER-CHARGE-SOURCES-1.expected-red.json","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-save-charge.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/editable-charge.ts","name":"chargeSourceView"},{"path":"packages/postgres-provider/src/staff-charge-sources.ts","name":"staffChargeSources"},{"path":"apps/web/src/component-registry.ts","name":"renderChargeSources"}]}
```
