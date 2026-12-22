# BUILDER-PENDING-1 — Keep competing drafts out of a pending storage change

Status: Local PostgreSQL tests and two hosted mutation controls passed. Full checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

A second field cannot start staging on the same live pointer and fence while the first proposal is pending or approved. If staging stops before the decision is recorded, a prepared generation protects the source release even when the next proposal targets another release. An authorized retry of the first pending request still works.

## Decisions

Keep the existing release lock across the check and the storage call. Look for competing preparations and orphaned storage generations before calling the materializer. Astra accepted the guard at 73020e1f8 and the test fixture changes at 02f4f2100. The latter also updates the generated count and classifies one historical dummy form UUID by exact fingerprint. The all-refs check had reported that single test line on unrelated branches.

## Slices

The original test reproduced a generated search column mismatch when a second field reached storage. The corrected test uses a sequence in the internal test schema so a rollback cannot erase the staging attempt count. The first proposal still activates and only its field appears.

## Controls

[Both hosted controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49077157846) reproduced the competing and interrupted cases and restored green.

## Gates

Two local PostgreSQL tests passed at f87e10b98. The fixture UUID replacement also passed its focused web test. The earlier [approval and replay controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49076296981) passed after retargeting the upgrade control to the qualified column.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='a cut after staging|a separate passkey reviewer' test/postgres/staff-field-preview.test.ts` with Docker running.

## Filed

Recovery for interrupted preparations, signed rollback, pilot deployment and support for concurrent candidates remain open. The check covers the signed-in submission path.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PENDING-1","base":"545e6c1914fa2bb69db091e6735076bb6319b098","head":"f87e10b9888f58c762b3f8ecf016a579a58bee27","changedPaths":["packages/postgres-provider/src/customization-service.ts","test/evidence/BUILDER-PENDING-1.expected-red.json","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"}]}
```
