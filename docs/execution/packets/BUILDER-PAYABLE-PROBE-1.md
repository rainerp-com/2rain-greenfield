# BUILDER-PAYABLE-PROBE-1 — Reconcile a separately entered supplier bill and payment

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

Company-owned records declared through Customize can issue and settle a supplier expense bill using the existing open-item and posting engines.

## Decisions

Use a bill, payment and allocation in the payable direction. Keep the incoming request separate. Verify that neither the chooser nor a direct declaration currently permits supplier bill generation.

## Slices

The [database test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49167630296/job/151250964232) issued CAD 32.47 to expense and payable, recorded payment against the same payable account and cash, and applied the full amount. Both open balances reached zero.

## Controls

The test rejects CAD 32.48 before applying the correct amount. It checks both stored balances and the four journal legs before and after replay.

## Gates

Astra accepted `949a0d133`. The focused PostgreSQL file passed. Its final tag brings shard 66 to 450 seconds after moving the 60-second unit availability test to shard 59, now 440 seconds. The shard and coverage checks passed locally.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-payable.test.ts`.

## Filed

The test uses preconfigured accounts and permissions. No stock receipt, automatic conversion, bank transfer or clearance of a receipt accrual is proved.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PAYABLE-PROBE-1","base":"f2902b5743ee089830d8dd19e8912aa0df676e60","head":"949a0d133edcf4e44b023437883216f68c9b9adc","changedPaths":["test/helpers/builder-payable.ts","test/postgres/builder-payable.test.ts","test/postgres/unit-down-members.test.ts"],"symbols":[{"path":"test/helpers/builder-payable.ts","name":"payableApplication"}]}
```
