# BUILDER-STOCK-BILL-MATCH-1 — Check a payable against its own stock columns

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49497263655

## Claims

A proposed comparison must use the same receipt and quantity as the configured stock payable. The internal check reads the product from each stored bill line.

## Decisions

Resolve the posting on the bill and require its product type to agree with the priced receipt. Reuse the existing stored comparison against the order and receipt. Leave documents without stock columns unchanged.

## Slices

The [stored comparison](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49495659732/job/152374160888) matched the five units and CAD 20 on the configured bill. A second draft for the same amount and a different product was refused without a decision. Both left the journal intact.

## Controls

Band A. The [six controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49495666874) cover product reference, type, receipt, quantity, actual stored mismatch and the earlier expense refusal. The expense refusal runs before the product checks so that a missing binding still fails at its original assertion.

## Gates

Astra accepted `63d7670c6`. The four focused unit checks, 14 local checks and both stored tests passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts`.

## Filed

The fixture installs the payable configuration. No supplier decision on this example, prior claims, issue authority, journal posting, payment or reversal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-BILL-MATCH-1","base":"f05310042c2fd479192f316bd4988ce9b459adb4","head":"63d7670c660e89836c5903683cde39581ae24323","changedPaths":["packages/canonical-model/src/posted-charge.ts","test/evidence/BUILDER-STOCK-BILL-MATCH-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/postgres/staff-stored-charge.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-charge.ts","name":"previewPostedCharge"},{"path":"test/helpers/builder-incoming-match.ts","name":"stockBillSetup"}]}
```
