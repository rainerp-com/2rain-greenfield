# BUILDER-CHARGE-DRAFT-1 — Design a charge form with links to a supply request and receipt

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49458497473

## Claims

An owner using Customize can publish an editable charge form that links an account and, for each line, a supply request line and a priced receipt line. Publication adds no posting or issue action.

## Decisions

Resolve both linked types from the installed stock flow, then check live access to both records and their lines. Rebuild all five members when the owner sends the design for review. Keep the account and the source choices visible across the two decisions. Show both line table parents to the approver.

## Slices

The [signed-in case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49456757312) starts with no configured supply plan. An owner published the plan, a priced receipt and a charge form. The test reads the actual approval text and the saved CAD 25 line. Publishing the form and saving the draft did not change the CAD 20 receipt journal.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49456750726) cover access, mixed proposals, duplicate display names, required amounts, precision, decision terms and exact reconstruction.

## Gates

Astra accepted `af73bb7af`. All 14 local checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The test uses administrative grants and a separate test approver. The charge form stores the two references independently. The price and quantity checks still run on a separate design. No payment, approval of a charge, automatic source consistency check or accounting issue is enabled.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-DRAFT-1","base":"d86190d87d4870f73afc47acb6ad3e421a4fd05b","head":"af73bb7af4ab43974170990540ada4e749332562","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","packages/customization/src/render.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-CHARGE-DRAFT-1.expected-red.json","test/evidence/BUILDER-DOCUMENT-HEADER-1.expected-red.json","test/helpers/staff-charge-design.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-save-charge.ts","test/postgres/staff-booked-inflow.test.ts","test/unit/document-match-customize.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftChargeRecord"},{"path":"packages/customization/src/linked-document-draft.ts","name":"staffChargeTargets"}]}
```
