# BUILDER-PREVIEW-1 — Preview an optional text field on a signed-in record

Status: evidence_ready
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

Behavioral, staff authorization. No new grant, migration, schema or protocol.

## Claims

1. A contextual Builder uses one active Location record, the same exact get and the five standard slots. It adds no navigation destination or operation.
2. The signed-in staff runtime requires a readable record and the existing environment-wide Customize author grant. An owner account or a company-scoped grant alone is insufficient. Changing the policy during a read discards the preview.
3. The preview applies one optional text field to a detached copy of the verified revision. It shows the record, field and change summary on desktop. Compact screens can inspect the field without editing it.
4. A preview leaves the stored Location rows, grants, memberships, customization patches, revisions, releases, admissions, approvals, activation preparations, attempts, history and pointer unchanged in the exercised requests. Authentication activity and read audit continue normally.

## Decisions

- Only the staff pilot provides the gateway. The demo editor, proposal writer and activation services remain separate. Saving and publishing are outside this preview.
- Match the modules on the active normalized definition. The contextual surface projection does not carry them. Eligibility on an ordinary record read does not load the revision.
- Bind the page guard to principal, tenant, environment, policy, release, pointer, fence, record revision and return scope. Issue the record read and the author check again on every preview.
- Chromium sends a null Origin on a native POST from a no-referrer page. Signed-in ERP pages at / use same-origin, as the login form does. Foreign and null origins remain rejected. Keep the identity and callback responses unchanged.

## Slices

- Open and inspect a field, return without saving. The task remains read-only on both service instances.

## Controls

- The permission tests remove the record switch check and direct-route grant check separately, accept a stale guard, or skip the final policy check during a controlled revocation.
- Expected-red controls on CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/49021671689 (evidence.yml, head ad7bb33ada6e54b9b379507ef707c3e977f53b08)
- `builder-author-switch` at ad7bb33ada6e: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing).
- `builder-author-grant` at ad7bb33ada6e: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing).
- `builder-preview-stale` at ad7bb33ada6e: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing).
- `builder-preview-revoke` at ad7bb33ada6e: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (1 passing).

## Gates

- [Staff journeys](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49021608475) at ad7bb33ad passed 10 staff session tests, 1 preview integration test and 1 Chromium passkey test spanning both listeners. Warm preview GET and POST each used 3 transactions and 26 statements including due activity refresh, within 3 and 40.
- Passed the focused surface contract, 43 architecture checks, changed-file lint and format, TypeScript, release freshness, shared derived values and language digest checks. Both [schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49020371437) were unchanged on c24355008, the same release and migrations as this candidate.
- Test setup initially lacked the create grant. The isolated setup principal has only the creation operation and gateway and its membership is revoked before the pilot starts. The signed-in test still exercises both listeners through their own staff entry adapters.
- Astra reviewed ad7bb33ada6e54b9b379507ef707c3e977f53b08 and returned PASS. Merging main 72215e4cc added upstream pricing work. Regenerating the authored application produced byte-identical output. Application release files, migrations and preview code are unchanged. Full integrated CI is pending.

## Test it yourself

1. In a signed-in staff instance, open a readable Location with the environment-wide Customize author grant. Choose **More → Customize**. Check for the preview-only banner.
2. Enter **Dock instructions**, then **Preview**. Check the field and change summary. Narrow to a phone width and verify only the read-only preview remains.
3. Choose **Back to record**. The Location has no new field. After revoking the grant, the entry disappears and the saved Builder URL is unavailable.
4. Run `node --import tsx --test test/postgres/staff-field-preview.test.ts` to reproduce the real grant race and stored-row checks.

## Filed

No save, release activation, assistant or recurring automation is exposed by this surface.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PREVIEW-1","base":"72215e4ccce67146f5546a614e9e354413c41460","head":"1a2be071dc809db04ccdd29a426061c918b77e43","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/api/src/staff-erp-transport.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/ledger-styles.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/browser/staff-signin.spec.ts","apps/web/test/surface-runtime-contract.test.ts","packages/domain/src/app/builder.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/surface-grammar-conformance.test.ts","test/evidence/BUILDER-PREVIEW-1.expected-red.json","test/helpers/composed-application-suite.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-browser-journey.ts","test/helpers/staff-builder-preview.ts","test/postgres/staff-field-preview.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffFieldPreview"},{"path":"apps/web/src/surface-contract.ts","name":"fieldPreviewPair"},{"path":"apps/web/src/component-registry.ts","name":"renderFieldPreview"}]}
```
