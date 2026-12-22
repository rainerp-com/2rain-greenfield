# BUILDER-CHARGE-ACCOUNT-1 — Check the saved account on each linked order

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49463359558

## Claims

Refuse an editable charge when its saved account differs from the selected reference on any of its source orders.

## Decisions

A trusted caller selects the required order reference by its released ID. Check its declaring record, role and target type. Read the charge account and each order account from the locked records before evaluating quantities or cost. The ordinary document path keeps its existing roles.

## Slices

In the [signed-in database case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458283426) the owner linked a supplier on the request. A second supplier with the same five units, same order and receipt, and correct CAD 20 total was refused without recording a match. The original supplier still went through a price hold and correction. The journal did not change.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49453396368) exercise the release reference, target, source, lifecycle, required single reference, location exclusion and saved account comparison.

## Gates

Astra accepted `bf1648874`. All 14 local checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The proof covers a single source order. The caller still chooses the reference. There is no screen to run this check. It neither deducts previous settlements nor authorizes posting.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-ACCOUNT-1","base":"c28a0cdef7814e499c0a4afbc8902f7b19e652c4","head":"bf1648874254bdfde514a1e2ab5494cb5333e96a","changedPaths":["packages/customization/src/editable-charge.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-CHARGE-ACCOUNT-1.expected-red.json","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-save-charge.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/editable-charge.ts","name":"editableChargeTerms"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recordStoredChargePreview"}]}
```
