# BUILDER-DRAFT-1 — Check staff author access on draft retries

Status: Focused PostgreSQL proof complete. Full CI and integration pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49059749588

## Claims

1. An authorized staff member can save a proposal and retry it without duplicating the patch. After the author grant is revoked, that same staff session cannot retrieve the earlier proposal through an exact retry.

## Decisions

- Check the verified staff context and current author grant inside the proposal lookup transaction. Hold the policy epoch lock until the transaction ends. The database checks again at insertion.
- Keep the existing non-staff path. The staff service exercise does not expose a new HTTP route or change preview behavior.

## Slices

- Staff proposal lookup, with a real database test for grant, retry and revocation.

## Controls

- Claim 1 — `staff-draft-reuse-revoked` omits the lookup check. The retry after revocation then succeeds, failing the named assertion. The runner restored all 19 passing tests.

## Gates

- Commit `85d82ca4f` passed the release approval suite, expected-red control, lint and formatting. Astra confirmed the scope, grant predicate and lock order in a static read. The full run above covers the branch before integration with TRAIN-11.

## Test it yourself

Run `node --import tsx --test test/postgres/release-approval.test.ts` with Docker. Look for “production Customize drafts use the authenticated pilot proposal writer”. The same session first lacks the grant, receives it, drafts, retries and loses the grant. Only the middle two requests succeed.

## Filed

- Signed-in Builder still needs an explicit save path, staff approval and verified activation. Do not give the web process a database administrator connection.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DRAFT-1","base":"a1197d50723299e833efb131ae537148397f2ec0","head":"85d82ca4f5b630210d85010ca28629983b1ad300","changedPaths":["packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/request-context.ts","test/evidence/BUILDER-DRAFT-1.expected-red.json","test/helpers/staff-decision-checks.ts"],"symbols":[{"path":"packages/postgres-provider/src/request-context.ts","name":"assertStaffCustomizationAuthor"},{"path":"packages/postgres-provider/src/customization-service.ts","name":"PostgresCustomizationService"},{"path":"test/helpers/staff-decision-checks.ts","name":"checkStaffCustomizationWriter"}]}
```
