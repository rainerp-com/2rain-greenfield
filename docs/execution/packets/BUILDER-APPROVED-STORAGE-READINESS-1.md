# BUILDER-APPROVED-STORAGE-READINESS-1 — Preserve approval while storage preparation is pending

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461

## Claims

An early staff activation delivery reports that storage is pending and leaves the approval usable. This change does not grant the verifier permission to prepare storage.

## Decisions

Use the existing permission and confirmation checks. Keep approval independent from drafting and storage preparation.

## Slices

[Implementation at `2e7cac31c`](https://github.com/rainerp-com/2rain-greenfield/commit/2e7cac31c7d8807e30a03d5d035cc9c9bd9f6cc1). The following focused jobs passed for [test/postgres/staff-supplier-settlement.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50167613735/job/154707046138) and [test/postgres/release-approval.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50167613735/job/154707046153) and [test/postgres/signature-slot-rollback.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50167613735/job/154707046032).

## Controls

Before the fix, the first early verification closed the attempt. The supplier journey now checks two premature deliveries, no terminal outcome and later successful publication with the same approval. The rollback checks cover an existing signature workflow.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215282931) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461) passed at `857b13708`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-supplier-settlement.test.ts test/postgres/release-approval.test.ts test/postgres/signature-slot-rollback.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-APPROVED-STORAGE-READINESS-1","base":"4ef08b558166e5c9582e1f5e497100e97681dd19","head":"2e7cac31c7d8807e30a03d5d035cc9c9bd9f6cc1","changedPaths":["apps/api/src/staff-decisions.ts","packages/postgres-provider/src/release-activation-service.ts","test/postgres/staff-supplier-settlement.test.ts"],"symbols":[]}
```
