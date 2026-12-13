# BUILDER-SUBMIT-1 — Send a saved field for separate approval

Status: Local integration proof passed. Hosted checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931

## Claims

1. The signed-in form sends the saved patch for review. Changing the signed token or preview fails. A retry returns the same request.
2. The author cannot activate an unapproved change. A different account can approve the exact field with a signed test assertion. Reusing a decision leaves the same activation attempt.
3. A second proposal for the same release cannot claim that approval before or after activation. The verified release displays the new field on the original record. Replaying the approved patch leaves the live version unchanged.

## Decisions

The staff listener receives a narrow submission function. Approval and activation stay outside that listener. Astra identified an equivalent patch submitted after approval. Resolve the patch from the actual verified activation when rebuilding the live chain.

## Slices

Two HTTPS listeners serve the existing session and form. The test provisions an authenticated session, exercises the identity and verifier roles with a test credential, then calls the activation kernel. A real browser and human passkey are outside this test.

## Controls

- [Altered signature and field](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49073980128).
- [Equivalent patch at activation and replay](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49076296981).

## Gates

Astra accepted the integrated code at 3fdef390390a0f10724ada3d16acdeffbca3143e. The local test checks refusal on both paths. It does not inspect the status label of the equivalent draft.

Local PostgreSQL integration, TypeScript and focused lint passed. The browser rendering and tour tests passed before the provider-only correction. The full hosted run is linked above.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='a separate passkey reviewer' test/postgres/staff-field-preview.test.ts` with Docker running.

## Filed

The pilot launcher still offers preview only. Staff rollback, interrupted staging recovery and custom transaction authoring from blank remain open.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUBMIT-1","base":"7130518eb56e847ebbfacb986d660915abadb00a","head":"89b85904c4784c9994260f297af9fb79521e6ff8","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","packages/postgres-provider/src/customization-lineage.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-SUBMIT-1.expected-red.json","test/helpers/staff-browser-fixture.ts","test/helpers/staff-decision-checks.ts","test/postgres/staff-field-preview.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"},{"path":"packages/postgres-provider/src/customization-lineage.ts","name":"readCustomizationLineage"}]}
```
