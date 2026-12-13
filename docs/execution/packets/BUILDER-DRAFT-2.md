# BUILDER-DRAFT-2 — Check the previewed release before saving a staff proposal

Status: PRs #282 and #283 merged. The generation check and Save draft are undergoing combined testing.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49067562382

## Claims

1. The staff preview service requires a staff session and a host-supplied preview generation. The pointer ID, release ID and fence must all match, including when reusing a draft.
2. The generation is copied before the first asynchronous call and checked again under the release lock before reuse or staging. A rollback can restore the same release at a different fence.

## Decisions

- Keep the ordinary draft entry point for other callers. The new service method always uses the visual Builder channel. An authenticated host must get the generation from the reviewed view and validate the proposed change.
- Integrate after [staff authorization on retry](https://github.com/rainerp-com/2rain-greenfield/pull/283). This packet alone does not add that grant check.

## Slices

- The signed-in service can reject an outdated proposal before creating or returning the matching draft.

## Controls

- Five staff-preview-base controls remove the actor, missing-generation, pointer, release or fence check one at a time. Each failed its own assertion and restored 19 passing PostgreSQL tests.

## Gates

- [The service checks passed together](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49062797647) before adding the form. [PR #283](https://github.com/rainerp-com/2rain-greenfield/pull/283) merged with the same staff grant check.

- TypeScript, lint, formatting and focused tests passed. Astra confirmed the service handoff at e6d88f6d1 conditional on #283. The local integration with #282 and #283 at c18d20327 passed all 19 approval tests, including revoked reuse. The full run above targets that combined candidate.
- The tests submit different identities and generation values. They do not simulate a swap during compilation.

## Test it yourself

Run `node --import tsx --test test/postgres/release-approval.test.ts`. The production Customize proposal writer test checks stale values before and after the first successful save. A fresh authorized retry reuses that proposal.

## Filed

- [Save draft](BUILDER-SAVE-1.md) uses this check in a signed-in test host. The pilot launcher still needs a restricted writer. Approval and activation stay separate.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-DRAFT-2","base":"a1197d50723299e833efb131ae537148397f2ec0","head":"e6d88f6d11d556de63778c400ce3e2a8fa8890b8","changedPaths":["packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/request-context.ts","test/evidence/BUILDER-DRAFT-2.expected-red.json","test/helpers/staff-decision-checks.ts"],"symbols":[{"path":"packages/postgres-provider/src/customization-service.ts","name":"matchesStaffPreview"},{"path":"packages/postgres-provider/src/request-context.ts","name":"isStaffRequest"},{"path":"test/helpers/staff-decision-checks.ts","name":"checkStaffCustomizationWriter"}]}
```
