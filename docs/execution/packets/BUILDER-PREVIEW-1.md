# BUILDER-PREVIEW-1 - Signed-in staff optional field preview

Status: WIP checkpoint only, not approved for integration
CI tier: pending full
Critical review outstanding. Base 9d51dad6e.

## Scope

- Mount one contextual Builder over the Location record's existing get. Match exactly one active record and the five standard slots. The Builder binds no operations.
- Use a staff-only pilot gateway with the runtime pool. Check the existing environment-wide author predicate. Load the verified active revision within the read snapshot, then apply one optional text field on a detached copy.
- This is a shape preview only. No save, release staging, approve, publish, apply-to-live, demo impersonation, migration, permission or credential changes. No protocol or reader version changes.

## Decisions

- The normalized definition supplies module references missing from the contextual projection. Match modules there before offering a field preview. The ordinary record checks eligibility without loading the revision bytes.
- The stale-page digest covers the current principal, policy, scope link, generation and record revision. Staff session and grant checks remain independent. Back to record discards the preview.
- The previous reader refuses the newly mounted Builder binding. Older application definitions have no corresponding Builder, so no matching entry is offered.

## Verification and remaining work

- Generated and rechecked app release lineage. Four focused catalog and pairing tests passed, including orphan, ambiguous, incomplete, reordered, incompatible and retired controls. Pilot import and customization sandbox boundary checks passed (2/2).
- Typecheck passed. Changed-file lint and formatting passed.
- No real PostgreSQL or pilot browser run at this checkpoint. Before integration, prove real passkey GET and POST on both instances, active read and grant isolation, revocation in flight, stale generation, duplicate input, CSRF, forged identity, mixed actions and unchanged persisted rows. Measure the warm request budget including due activity refresh. Validate desktop and compact rendering.
- Also pending expected-red mutations, schema snapshots, generated registry checks, grammar and full architecture checks, language coverage, unit and downstream suites, independent review and full integrated CI. Reconcile shared release outputs on the integration base.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='compiled preview' apps/web/test/surface-runtime-contract.test.ts` for the declared slot and record pairing.
The intended pilot flow is to open a readable Location with the author grant, choose Customize, enter a distinct field name and choose Preview. Check the preview-only banner and use Back to record. This flow remains unverified.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PREVIEW-1","base":"9d51dad6e1b1e1162dff9328eefb5c9689fc7706","head":"1dafe2590474f6932bd9d6665afcfe02e38bba67","changedPaths":["apps/api/src/pilot-composition-root.ts","apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/ledger-styles.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","apps/web/test/browser/message-catalog.spec.ts","apps/web/test/surface-runtime-contract.test.ts","packages/domain/src/app/builder.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/staff-field-preview.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffFieldPreview"},{"path":"apps/web/src/surface-contract.ts","name":"fieldPreviewPair"},{"path":"apps/web/src/component-registry.ts","name":"renderFieldPreview"}]}
```
