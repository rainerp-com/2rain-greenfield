# BUILDER-CHARGE-AMOUNT-1 — Show when the saved charge amount disagrees with the quantity and unit price

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49503171916

## Claims

While comparing an editable charge with a receipt, staff can spot an amount that was left behind when the price or quantity changed.

## Decisions

Require the identical visible amount in the detail and selected line. Multiply the two exact decimal coefficients and round once to the two decimal places of the charge amount. This arithmetic uses only the charge line.

## Slices

The [signed-in check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49499528709/job/152388961364) changed the unit price to CAD 4 but kept CAD 25 on five units. The page showed both CAD 25 and CAD 20. The internal comparison refused the stale amount without a new decision. Saving CAD 20 cleared the warning.

## Controls

Band A. [Seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49499537533) cover each withholding path, inconsistent rows, missing warning, rounding, premature rounding and the live comparison.

## Gates

Astra accepted `c5890474d`. All 14 local checks, three web tests, 16 unit tests and the staff workflow passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The warning is for visible saved lines with a two-place base and no tax or discount. It neither changes the amount nor confirms a posting.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-AMOUNT-1","base":"2b14087035b895d5d4b9773755830699562e3265","head":"c5890474d2b3a7c1a2a25ad6506feeb980c4a8aa","changedPaths":["apps/web/src/saved-charge-differences.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/postgres-provider/src/staff-charge-sources.ts","test/evidence/BUILDER-CHARGE-AMOUNT-1.expected-red.json","test/helpers/staff-save-charge.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-charge-sources.ts","name":"visibleChargeAmount"},{"path":"apps/web/src/saved-charge-differences.ts","name":"savedChargeDifferences"}]}
```
