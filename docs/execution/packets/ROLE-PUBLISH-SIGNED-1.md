# ROLE-PUBLISH-SIGNED-1 — the signed-in owner composes a staff role as an ordinary reviewed Customize change

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Tier: Critical (permissions). Branch `packet/ROLE-PUBLISH-SIGNED-1` from `claude/batch-239` 357561176; fix round on review REVISE 395a9e9. Critical paths: migration **0184** (next free on batch-240; renumber at integration if taken). Not touched: release-activation.ts, release-verification-service.ts, trust/**. No platform permission or grant added or widened. Stops: none.

## Claims
1. One generic patch kind `saveStaffRole` {roleKey, label, applicationPermissions}: same draft, lineage, staff review, passkey approval and activation as every Customize change, from the Builder or the AI drafter.
2. A role holds only active declared application permissions (never `all`, staff management or `northstar.runtime:*`), checked when applied (both channels) and in the Builder.
3. Delegation (D3): the author must hold each permission in every company the role can be assigned in, i.e. through an environment-wide membership; checked at the offer, at draft (once, under the release lock), at submission (both channels) and by the database while the role awaits review/approval.
4. Composing, approving or activating a role gives its author and approver nothing; nobody holds a new role until an owner assigns it.
5. The composer cannot approve their own role (existing separate-approver rule), proven with the exact refusal.
6. Widening is a new reviewed change and widens nobody. Narrowing (ruling) narrows current holders at go-live, one audit row each (`north_star_internal.staff_role_narrowings`); the preview says how many people lose what.
7. The database admits the no-storage staff review only for `saveStaffRole`; every other patch kind still needs a PREPARED storage generation.
8. Employee: create and read, refused update, nothing in a second company; after narrowing, refused read; after revocation, refused at all.

## Review items -> what changed
- S1 -> fix (i): 0184's no-storage branch now requires `x.terms->0->'change'->>'kind'='saveStaffRole'` (the ruling: limited by the database to the kind that genuinely has no storage); TypeScript gate kept. Controls `staff-review-without-storage-any-kind` (SQL, killed by a rolled-back reshaping of a storage-bearing field's preparation) and `storage-change-prepared-without-storage` (TS; the mutated path fails closed at submission). Snapshot hunk regenerated.
- C1(a) -> journey saves "Archive clerk", revokes the permission, submits: `CUSTOMIZE_ROLE_NOT_DELEGABLE`, no preparation row. Control `role-submitted-after-author-lost-permission`.
- C1(b) -> no hook reaches between the two draft checks, so the pre-lock check is deleted; the in-lock check is the single draft-time enforcement (refusal mapped in `draft()` and `draftStaffPreview`). Control `role-draft-delegation-check-removed`.
- D3 (ruling) -> `undelegablePermission`, the composer's held set and the 0184 re-check count only environment-wide memberships. Journey: an employee holding create in one company, given an author grant, is refused. Control `role-delegable-from-another-company`.
- D6 (ruling) -> eval-case exception removed; scored case SR01 (`staffRole` expectation, scored in build-eval.ts on the accepted patch). No new AI authoring exception.
- Narrowing (ruling) -> 0184 trigger `staff_narrow_role_holders` (AFTER INSERT SWAPPED_VERIFIED, SECURITY DEFINER like `card_install_guards`): holders of a wider version move to the version keeping what both allow (exactly the new version for a pure narrowing), audit row each. Builder preview counts losses (`staffRoleHolderLosses`, admin pool, counts only); reviewer text says holders lose what is removed. Journey proves a mixed change (drop read, add update): the holder keeps only create, on a version not in the catalog. A pure widening moves nobody; a trigger bug that moved holders onto a wider version would also abort go-live on the audit's non-empty `removed` check (observed). Controls `role-holders-not-narrowed`, `role-narrowing-gives-added-permission`, `role-activation-grants-author`.
- AI draft (ruling, L5) -> `prepareStaffReview` admits an own `conversationalAi` `saveStaffRole` through the fresh-confirmation rule plus the delegation check; the Builder reopens the newest saved role; submit confirms. Journey: AI-drafted "Count review" reopened, sent, approved, live.
- L1 -> journey first publishes field "Count note" (release with module storage), then composes, approves, publishes, assigns, widens and narrows roles on it: `#prepareStorage` with an unchanged plan works; no blocker.
- L2 -> fixed: 0184 re-checks delegation while a role awaits review or approval (journey; control `role-reviewable-after-author-lost-permission`). Go-live itself is not re-checked; assignment stays ceiling-checked (0118).
- L3 -> superseded by D3 (company now matters, see above).
- L4 -> Builder says "This changes the existing role X." before the permission list (journey asserts it).
- L6 -> stated: `draft()` without an actor (customize-cli, local demo) checks delegation against the service identity; `checkStaffAuthor` is a no-op outside staff; operator/local paths, not a signed-in owner.
- Announce: no reader-rung claims; Customize authoring is runtime-only, never composable. `expected-red-live-target` CLASSIFIED regenerated (1231 -> current) and run. 0184: `SET search_path` everywhere; one SECURITY DEFINER trigger function, no GRANT. Shard estimate 840 s. Activation is still `f.review.activate` (gap c).
- Controls -> self-approval now `/separate approver/u`; revoke control expects its own message; missing controls added (delegation x3, no-storage x2, grants-nothing, narrowing x2).

## Disclosed test-only setup (owned elsewhere)
First grants come from fixtures: owner author grant (`grantPreview`), reviewer membership and eligibility (`inviteReviewer`), owner approver eligibility, the employee's author grant (D3 case). Activation is the service call (gap c). The identity rate window is shifted twice (shared address); the limit is unchanged.

## Controls (test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json, 13; run red locally, restored)
4 original + 9 above. All 13 reproduced red and restored at 521534460 (12 in one run, the 13th alone after a runner timeout).

## Gates (lane, local)
- typecheck green; eslint + prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (3886 entries).
- PostgreSQL `staff-published-assignment.test.ts`: 3/3 (675 s, journey about 360 s; journey re-run green at the final head). Unit: whole `test/unit` 2452 tests, 23 reds all shallow-clone/unfrozen-tree artefacts, green after unshallowing and committing; `learn-tour` button inventory fixed (pre-existing red from the role buttons). `expected-red-live-target` green.
- NOT verified: full CI, Playwright suites, live SR01 model run, `check:schema` (local PG reorders one overload; only 0184 hunks kept).

## Test it yourself
1. Owner: open a record, Customize, publish a field. Under "Staff role" name "Stock count desk", tick create and read on inventory transactions, Preview, Save draft, Send for review.
2. A second person approves on Decisions with a passkey; the owner trying is refused. After it goes live, assign it on Decisions to an employee.
3. Employee: create and read work, update does not, nothing in another company.
4. Re-open the role with create and update ticked (read unticked): the preview says "1 person who holds this role loses" read. After review and go-live the employee can no longer read, and still cannot update.
5. Ask the assistant for a role; open Customize: it reopens under "Saved staff role" and can be sent for review.
6. Revoke on Decisions: the employee can do nothing.
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "ROLE-PUBLISH-SIGNED-1",
  "base": "357561176e49d9221cf1c4949e28b3ce22f8dc66",
  "head": "5215344602771e4ad21f77af0cf6f20f6c0f805d",
  "changedPaths": ["apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/staff-role-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0184_staff_review_without_storage.sql", "db/schema.snapshot.json", "docs/execution/audits/AI-COVERAGE.md", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/staff-role.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-refund-draft.ts", "packages/postgres-provider/src/staff-role-draft.ts", "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/BUILDER-AI-REVIEW-1.expected-red.json", "test/evidence/BUILDER-REFUND-SCREEN-1.expected-red.json", "test/evidence/BUILDER-REFUND-SUBMIT-1.expected-red.json", "test/evidence/BUILDER-REVIEW-1.expected-red.json", "test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-planning-session.ts", "test/postgres/staff-published-assignment.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/learn-tour.test.ts", "test/unit/staff-role-selection.test.ts"],
  "symbols": [{"path": "packages/customization/src/apply/staff-role.ts", "name": "saveStaffRole"}, {"path": "packages/customization/src/apply/staff-role.ts", "name": "undeclaredStaffRolePermission"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "composeStaffRole"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "staffRoleChoices"}, {"path": "packages/customization/src/render.ts", "name": "staffRoleLines"}, {"path": "packages/postgres-provider/src/staff-role-draft.ts", "name": "staffRoleDraft"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "undelegablePermission"}, {"path": "packages/postgres-provider/src/composed-application-runtime.ts", "name": "insertReleasePreparationWithoutStorageTransition"}, {"path": "apps/web/src/app-server.ts", "name": "previewRole"}, {"path": "apps/web/src/component-registry.ts", "name": "renderRoleSlot"}, {"path": "test/helpers/staff-planning-session.ts", "name": "planningSessionFor"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "staffRoleHolderLosses"}, {"path": "packages/postgres-provider/src/staff-refund-draft.ts", "name": "submitConfirmedStaffChange"}, {"path": "test/agent/build-eval-cases.ts", "name": "StaffRoleExpectation"}]
}
```
