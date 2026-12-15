# BUILDER-STOCK-BILL-ACCOUNT-1 — Check the order account on a configured payable

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49500950442

## Claims

The internal comparison of a configured stock payable requires an explicit account link on the order. The stored supplier must agree on every order and on the bill.

## Decisions

Use the existing counterparty on the payable. Require an active, required order header reference to the same type. A location or a reference on a different type cannot substitute. The caller selects a role, never the supplier record.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49497671226/job/152381589901) received five units and checked a CAD 20 bill. A different supplier failed even with the same product and price. The correct draft was the only one with a saved price result.

## Controls

Band A. [Eight controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49497679622) cover the choice, source, required link, target, returned binding, recorded supplier and earlier product and expense refusals.

## Gates

Astra accepted `2b1408703`. All 14 local checks, four focused unit tests, fixture compilation and the two stored tests passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

The comparison uses an explicitly selected order role. A fixture installs the payable and a trusted caller supplies that choice. This does not settle a receipt or authorize issue.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-BILL-ACCOUNT-1","base":"63d7670c660e89836c5903683cde39581ae24323","head":"2b14087035b895d5d4b9773755830699562e3265","changedPaths":["packages/canonical-model/src/posted-charge.ts","packages/postgres-provider/src/stored-charge-preview.ts","test/evidence/BUILDER-STOCK-BILL-ACCOUNT-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/helpers/staff-stored-receipt.ts","test/postgres/staff-stored-charge.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-charge.ts","name":"previewPostedCharge"},{"path":"packages/postgres-provider/src/stored-charge-preview.ts","name":"recordStoredChargePreview"}]}
```
