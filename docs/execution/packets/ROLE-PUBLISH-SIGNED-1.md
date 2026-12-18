# ROLE-PUBLISH-SIGNED-1 — the signed-in owner composes a staff role as an ordinary reviewed Customize change

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Tier: Critical (permissions). Branch `packet/ROLE-PUBLISH-SIGNED-1` from `claude/batch-239` 357561176. Critical paths: migration **0184** (next free number; unavoidable, see D2). Not touched: release-activation.ts, release-verification-service.ts, trust/**. No permission or grant added or widened. Stops: none.

## Claims
1. One generic patch kind `saveStaffRole` {roleKey, label, applicationPermissions} adds a role, or replaces the selection of an existing role made of selected permissions. Same draft, lineage, staff review, passkey approval and activation as every Customize change; AI drafter offers the same kind.
2. A role may contain only active permissions the definition declares (never `all`, staff management or `northstar.runtime:*`), enforced when the change is applied (both channels) and in the Builder.
3. An author may only include permissions they hold now: offered choices, preview, draft (twice, incl. under the release lock) and submission each check the author's own live grants (`CUSTOMIZE_ROLE_NOT_DELEGABLE`).
4. Composing or approving grants nothing: owner and reviewer grant sets are identical before and after activation; nobody holds the role until an owner assigns it.
5. The composer cannot approve their own role, even with approver eligibility (existing separate-approver rule, now proven for roles).
6. The reviewer sees each permission by label and exact ID ("Adds the staff role ... Nobody holds it until an owner assigns it."), not "No change a person would see".
7. Widening a live role is a new reviewed change; publishing it creates a new role version and does not widen anyone who holds the old one.
8. After assignment the employee can create and read inventory transactions and is refused update; refused everywhere in a second company; after revocation refused at all.

## Decisions
- D1 New patch kind: none existed for roles; `saveStaffRole` is generic (any declared permissions), not industry-specific.
- D2 Migration 0184: the staff review terms required a prepared storage generation, and a role-only release has no storage transition. 0184 admits a single-patch staff review on the existing no-storage preparation (no plan digest, no generation, within 23 h). Everything else in 0163 unchanged; snapshot regenerated locally, only that function's hunk kept.
- D3 "Allowed to delegate" = the author holds the permission now through an active membership, role and grant of their own (read under their own context). Narrowest rule the codebase already supports; no new grant concept.
- D4 Role key = hyphenated name; a name matching an existing selectable role revises it (shown as added/removed). Admin (all + staff management) is never rewritten.
- D5 The journey joins `staff-published-assignment.test.ts` (shard 107, alone, estimate 430→770 s under the 1100 s single-file ceiling) because a new shard needs a CI workflow edit.
- D7 Six existing controls named text this packet changed (two in 0163 now redefined by 0184; review-admission and refund-token lines). Each re-pointed to the same mutation on the live text and re-run red: builder-review-direct-alias, builder-review-upgrade, builder-review-author, ai-review-builder-channel-only, refund-screen-own-token, refund-submit-not-field-path.
- D6 `saveStaffRole` gets an eval-case exception (dated, owner this packet), not an AI authoring exception; DRAFTER_EXCEPTIONS unchanged.

## Disclosed test-only setup (owned elsewhere)
First grants in a blank company are OUT OF SCOPE and come from existing fixtures: the owner's Customize author grant (`grantPreview`), the reviewer's decision membership and approver eligibility (`inviteReviewer`), the owner's approver eligibility (needed to grant, as in BUILDER-STAFF-PUBLISHED-GRANT-1). Activation after approval is the existing service call (gap c). The test shifts the identity rate window once before enrollment and once before revocation: three browsers share one address and the 30-per-15-min limit; the limit is unchanged.

## Controls (test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json; each run red locally, restored)
- role-undeclared-permission-accepted -> 2; role-self-approval-accepted -> 5 (0092 check removed);
  role-access-kept-after-revoke -> 8 (0118 revoke no-op); role-usable-in-another-company -> 8 (company memberships read as global).

## Gates (lane, local)
- typecheck green; eslint + prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (3877 entries); this packet's 4 and the 6 re-pointed controls run red.
- PostgreSQL `staff-published-assignment.test.ts`: 3/3 (two existing tests + the new journey; 168 s for the journey alone). Unit: staff-role-selection 10/10, customization-upgrade 106/106, ai-draft family 180/180, ai-coverage + gates 15/15, learn-guide + surface-runtime-contract green; customization 78/78 (after unshallowing the clone). check-records: no finding for this record.
- Architecture: hygiene suite-tag and reachability shard/budget checks green; Docker-cleanup and lock-wait tests need real Docker / non-root. NOT verified: full CI, Playwright suites.

## Test it yourself
1. Sign in as the owner, open a record, choose Customize. Under "Staff role", name it "Stock count desk" and tick two permissions (e.g. create and read on inventory transactions). Preview: the page lists exactly those two.
2. Save draft, then Send for review. Nothing goes live; the role is not offered for assignment yet.
3. A second person signs in, opens Decisions, finds the customize change, reads "Adds the staff role ... with exactly these permissions" and confirms with their passkey. The owner trying to review it is refused.
4. After activation, the owner assigns the role on Decisions (Find company staff roles) to an employee with a passkey.
5. The employee can create and read, not update; nothing in another company. Revoke on Decisions: the employee can do nothing.
6. Tick a permission you do not hold (or edit the form to an undeclared ID): the preview is refused and nothing is saved.

## Filed
- Activation after approval is still a service call (gap c); first grants still operator steps (gap a).
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "ROLE-PUBLISH-SIGNED-1",
  "base": "357561176e49d9221cf1c4949e28b3ce22f8dc66",
  "head": "484df2c941ff5b2f6d1bf8ac074a2e43c4fcea11",
  "changedPaths": ["apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/staff-role-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0184_staff_review_without_storage.sql", "db/schema.snapshot.json", "docs/execution/audits/AI-COVERAGE.md", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/staff-role.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-role-draft.ts", "test/agent/build-eval-cases.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/BUILDER-AI-REVIEW-1.expected-red.json", "test/evidence/BUILDER-REFUND-SCREEN-1.expected-red.json", "test/evidence/BUILDER-REFUND-SUBMIT-1.expected-red.json", "test/evidence/BUILDER-REVIEW-1.expected-red.json", "test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json", "test/helpers/staff-planning-session.ts", "test/postgres/staff-published-assignment.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/staff-role-selection.test.ts"],
  "symbols": [{"path": "packages/customization/src/apply/staff-role.ts", "name": "saveStaffRole"}, {"path": "packages/customization/src/apply/staff-role.ts", "name": "undeclaredStaffRolePermission"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "composeStaffRole"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "staffRoleChoices"}, {"path": "packages/customization/src/render.ts", "name": "staffRoleLines"}, {"path": "packages/postgres-provider/src/staff-role-draft.ts", "name": "staffRoleDraft"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "undelegablePermission"}, {"path": "packages/postgres-provider/src/composed-application-runtime.ts", "name": "insertReleasePreparationWithoutStorageTransition"}, {"path": "apps/web/src/app-server.ts", "name": "previewRole"}, {"path": "apps/web/src/component-registry.ts", "name": "renderRoleSlot"}, {"path": "test/helpers/staff-planning-session.ts", "name": "planningSessionFor"}]
}
```
