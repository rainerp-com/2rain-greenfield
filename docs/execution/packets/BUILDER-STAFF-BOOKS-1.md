# BUILDER-STAFF-BOOKS-1 — Post stock cost from a signed-in demand design

Status: Merged in [PR #299](https://github.com/rainerp-com/2rain-greenfield/pull/299) at `c399ca84a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49221682381).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49212897140

## Claims

From a company without a demand plan, the owner submitted a new priced stock plan through Customize. A separate approval activated its stock operations. After accounting setup, confirmation and full return balanced both physical inventory and the general ledger.

## Decisions

Keep the receipt binding on the supplied purchasing route. Install matching authored and compiled inputs in the staff fixture. Verify the new release and use the staff gateway for its operations. Leave separate permission and accounting setup explicit.

## Slices

The owner chose a product, location, quantity and customer relationship. Submission left the live configuration unchanged. The supplied purchase route brought in ten units at CAD 2.50 each. The new plan issued six units and restored the six on return. Replaying confirmations preserved the original invocation. The original receipt clearing entitlement remained open.

## Controls

The [return disclosure control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49211830167) changes the direction shown on review. Each action also has to refuse a preview before the action was enabled.

## Gates

Astra accepted `5c6ace3d0`. The [staff tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49211823538) exercise the new case and the prior quantity planning and unpriced stock case. All 14 preflight steps passed. No production code changed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

The independent decision uses a fixture identity. The purchase order and receipt binding were supplied. Permission grants, company accounting setup and action enablement are administrative fixture steps. The test does not cover payment, a refund or partial fulfillment.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-BOOKS-1","base":"1fa22f2561999a0402d47b9898ae2ff57cb96052","head":"5c6ace3d0b52211ba6a0a50812e595b57c1efe27","changedPaths":["test/evidence/BUILDER-STAFF-BOOKS-1.expected-red.json","test/helpers/staff-booked-issue.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-priced-receipt.ts","test/postgres/staff-stock-planning.test.ts"],"symbols":[{"path":"test/helpers/staff-booked-issue.ts","name":"staffBookedIssue"},{"path":"test/helpers/staff-priced-receipt.ts","name":"staffPricedReceipt"}]}
```
