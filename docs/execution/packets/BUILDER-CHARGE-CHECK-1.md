# BUILDER-CHARGE-CHECK-1 — Preview the price of a saved owner-designed charge

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49466909971

## Claims

The internal preview can check a charge that staff save using the signed-in Builder design. Read the posted stock cost and all active draft lines without adding an issuing role or any permission to post.

## Decisions

Separate the calculation inputs from an issuing role. Use the same member identities as the Builder and check the required references, stock roles, exact price, amount, currency, owner conflicting unit and currency exclusions and absence of a lifecycle. Require the trusted caller to select the order rate. Reuse the stored preview and its exact generation fence.

## Slices

The [database cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458217714) covered both a charge with issuing roles and a new owner-built form. The owner built supply requests, arrivals and a charge form. Staff saved five units at CAD 5. The internal check found a CAD 5 difference against posted stock. The corrected CAD 20 matched. A sixth unit failed. The first two results remained in history and the journal stayed unchanged.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458210290) cover the original source, scope, lifecycle and issue exclusions, price basis, required stored fields, currency path, tolerance and inclusion of all active lines.

## Gates

Astra accepted `c28a0cdef`. All 14 local checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The signed-in design and staff writes are real. An internal test caller chooses the order rate field and runs the preview. This does not expose a staff button, verify supplier identity or account for prior bill settlements. A price hold does not authorize or prevent posting yet. No bill was issued or paid.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-CHECK-1","base":"af73bb7af4ab43974170990540ada4e749332562","head":"c28a0cdef7814e499c0a4afbc8902f7b19e652c4","changedPaths":["packages/canonical-model/src/posted-charge-values.ts","packages/customization/src/editable-charge.ts","packages/customization/src/index.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/match-evaluation.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-CHARGE-CHECK-1.expected-red.json","test/evidence/BUILDER-CHARGE-DRAFT-1.expected-red.json","test/helpers/staff-charge-design.ts","test/helpers/staff-save-charge.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/editable-charge.ts","name":"editableChargeTerms"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recordStoredChargePreview"}]}
```
