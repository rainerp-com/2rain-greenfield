# BUILDER-CHARGE-BASE-1 — Trace a charge to the original clearing credits

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49469896054

## Claims

An internal check of a draft shows the pre-tax amount attributable to each receipt credit and the net price difference.

## Decisions

Use the original account, entry and line of the verified receipt. Keep the rounded shares by movement and charge line. Combine positive clearing amounts by original account and show the signed difference separately. A hold still stands. No current map, tax policy or posting role is assumed.

## Slices

The [owner receipt and stored charge tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49466701180) passed. A CAD 25 draft against CAD 20 of posted receipts showed the original CAD 20 clearing credit and CAD 5 difference. The corrected CAD 20 draft had no difference. Both checks left the journal unchanged.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49466966601) check attribution to the original account, journal entry and line, grouping, residual cents, debit and credit direction, zero relief, missing origins and offsetting differences.

## Gates

Astra accepted `65e78afa6`. All 14 preflight steps and the 15 clearing unit cases passed.

## Test it yourself

Run `node --import tsx --test test/unit/match-clearing.test.ts test/postgres/staff-booked-inflow.test.ts`.

## Filed

This is an internal explanation of the pre-tax base using original gross entitlements. It does not expose accounts in the browser, post a bill, claim an open amount, assign tax or authorize issue.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHARGE-BASE-1","base":"963ce81a3037d64313104c640985d7f45efa8544","head":"65e78afa6b6048231207926f7e27a89ed3dcad2c","changedPaths":["packages/postgres-provider/src/charge-base-distribution.ts","packages/postgres-provider/src/match-evaluation.ts","test/evidence/BUILDER-CHARGE-BASE-1.expected-red.json","test/helpers/staff-save-charge.ts","test/unit/match-clearing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/charge-base-distribution.ts","name":"chargeBaseDistribution"},{"path":"packages/postgres-provider/src/match-evaluation.ts","name":"recordMatchPreview"}]}
```
