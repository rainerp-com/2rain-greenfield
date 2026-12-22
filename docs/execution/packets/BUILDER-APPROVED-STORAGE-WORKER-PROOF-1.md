# BUILDER-APPROVED-STORAGE-WORKER-PROOF-1 — Verify the release switch after separate storage preparation

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461

## Claims

In the receipt-backed purchase test, the author sees the prior bill design until the verifier publishes the prepared release. The fixture coordinates separate database roles with shared fixture credentials.

## Decisions

Use the existing permission and confirmation checks. Keep approval independent from drafting and storage preparation.

## Slices

[Implementation at `b00f7af27`](https://github.com/rainerp-com/2rain-greenfield/commit/b00f7af2759e8afdfa7f343523150359c15db976). The following focused jobs passed for [test/postgres/staff-receipt-payable.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50173169652/job/154726457668).

## Controls

The worker refuses another attempt. Its receipt matches the tenant, environment, generation and both releases. The reader observes both sides of the switch. Production orchestration and the later payment design still need the publishing service.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215282931) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461) passed at `857b13708`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-APPROVED-STORAGE-WORKER-PROOF-1","base":"82ff7f49a5087c52454a1ce3a7785ba2ae9576f4","head":"b00f7af2759e8afdfa7f343523150359c15db976","changedPaths":["test/helpers/staff-browser-fixture.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
