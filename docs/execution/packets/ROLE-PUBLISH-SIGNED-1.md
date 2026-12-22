# ROLE-PUBLISH-SIGNED-1 — the signed-in owner composes a staff role as an ordinary reviewed Customize change

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Tier: Critical (permissions). Branch `packet/ROLE-PUBLISH-SIGNED-1` from `claude/batch-239` 357561176. Migration **0184** (renumber at integration: 0184 is taken on trunk; five manifest entries here and two in BUILDER-REVIEW-1 name the file). Not touched: release-activation.ts, release-verification-service.ts, trust/**. No permission or grant added or widened.

## Claims
1. One generic patch kind `saveStaffRole` {roleKey, label, applicationPermissions}: same draft, lineage, staff review, passkey approval and activation as every Customize change, both channels (AI drafter offers it; scored eval case SR01, no AI exception).
2. A role contains only active permissions the definition declares (never `all`, staff management or `northstar.runtime:*`), checked at apply time on both channels and in the Builder.
3. Delegation (ruling D3, same-company rule): the whole selection must be held by the author within ONE scope, environment-wide grants plus those of at most one company. Checked when offered and previewed (`heldScopes`), once at draft under the release lock, once at submission (both channels), and live in the review terms (0184), so a role stops being reviewable or approvable once its author loses a permission. Permissions held in two companies never combine.
4. Composing, approving or activating grants nothing to author or approver (asserted before/after each activation).
5. The author cannot approve their own role, even with approver eligibility.
6. The reviewer sees each permission by label and exact ID, and (ruling 2) a `roleHolders` term counted at review time: "N people who hold this role now lose what this change removes". The count is part of the signed terms, so a changed count needs a new review.
7. Widening is a new reviewed change and moves nobody. Narrowing (ruling): at every verified activation, each holder of a wider version moves to what both versions allow (exactly the published version when only removals apply to them), one audit row per holder in `north_star_internal.staff_role_narrowings`; nobody gains an addition.
8. After assignment the employee can create and read, not update; nothing in a second company; nothing after revocation.

## Review items (second review of ecce2e1) -> what changed
- S1 preview "nobody loses" uncounted -> `staffRoleDraft` takes `losses` as a required dependency; the pilot root builds the composer only with `staffRoleHolderLosses`; the service returns null (not zero) without a staff request; a throw or null renders "The number of people who hold this role now is unavailable". "Nobody ... loses anything" only for a counted zero. Tests: unit `staff-role-terms` (2) and the journey's narrowing preview (doesNotMatch). Controls `role-preview-nobody-loses-with-holders`, `role-preview-uncounted-as-nobody`.
- S2 no-storage path untested -> the first role is composed, approved and activated BEFORE the owner-built field (asserts no plan digest, no generation, "Sent for review", reviewable terms); the field follows; widen, narrow and AI roles run on the storage release. Control `role-without-storage-not-reviewable` (branch's plan check -> `false`).
- C1 control declared at the wrong assertion -> the `narrowedTo != narrower.version` assertion now carries the declared message (merged with the original lane's 5215344 wording). Pure narrowing restored: a second holder of the wider version (second company; test-only rows mirroring 0118's consumer) lands exactly on `narrower.version`; two audit rows asserted.
- C2 `storage-change-prepared-without-storage` -> measured: it reds at its declared message "the storage-bearing field was not sent for review with its storage" (the Builder refuses before terms are read); kept as declared.
- Record -> rewritten (this file). Stale header in `apply/staff-role.ts` fixed.
- Low: narrowing trigger compares exact (permission, resource) pairs (`allowed=pair`), not containment. `m.legal_entity_id IS NULL` in 0184 and the composer is replaced by the D3 scope rule; the 0184 scope and the composer's `heldScopes` stay behind pinned layers (draft and submission checks, `role-delegable-from-another-company`, `role-draft-delegation-check-removed`), not pinned themselves. The AI branch's `delegable` is covered by `role-submitted-after-author-lost-permission` only through the Builder-owned branch. Shard estimate: see Gates.

## Orchestrator rulings as taken
1. D3: a member of one company composes from what they hold there (journey: drafted); two companies never combine (journey: refused, nothing saved); the other company's permission alone is delegable (drafted). Delegation of such a role stays inside that company through 0118's assignment ceiling for non-owners.
2. Preview and reviewer both state the holder count; unreadable count -> "unavailable", never "nobody loses".
3. Positive no-storage role test restored (S2). 4. Both misdeclared controls now red at their declared assertion (C1 reworded, C2 measured). 5. Record updated.

## Stated limits
- Callers of `service.draft` without an actor are the operator/local-demo path (earlier L6).
- Narrowing fires on every verified activation: retiring a permission narrows too, a rollback to a narrower release narrows, a rollback to the wider one returns nothing.
- Delegation is not re-checked between approval and go-live; an assignment decided on the wider version while a narrowing activates is corrected only at the next activation.
- `staff_role_narrowings` has no reader (owner-only, no GRANT, no RLS); a later Decisions history screen for owners must show it.
- `staffRoleHolderLosses` reads counts through the admin pool, behind `isStaffRequest`.
- Product wiring: apps/api/src/staff-main.ts composes no Builder draft/review; the composer renders in the test fixture only (a later lane wires it). First grants and activation are still fixture/service steps (gaps a, c).

## Controls (test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json; runner, measured at the final head)
`expected-red.mjs run` over all 16 entries at 93d74a7: `OK (16 expected red(s) reproduced and restored)`; each mutated run red at exactly the declared test and message, each restored run green.
- Unchanged, re-measured: role-undeclared-permission-accepted, role-self-approval-accepted, role-access-kept-after-revoke, role-usable-in-another-company, staff-review-without-storage-any-kind, role-submitted-after-author-lost-permission, role-reviewable-after-author-lost-permission, role-holders-not-narrowed, role-activation-grants-author.
- storage-change-prepared-without-storage (C2) -> "the storage-bearing field was not sent for review with its storage" (measured, as declared).
- role-narrowing-gives-added-permission (C1) -> "a narrowing gave its holder the new version with its additions".
- role-delegable-from-another-company (re-pointed to the D3 scope match) and role-draft-delegation-check-removed -> "permissions held in two different companies were delegable together".
- NEW role-without-storage-not-reviewable (S2) -> "a role on a release with no storage change is not reviewable".
- NEW role-preview-nobody-loses-with-holders (S1, unit) -> "the preview said nobody loses anything while holders lose"; NEW role-preview-uncounted-as-nobody (ruling 2, unit) -> "the preview said nobody loses anything without a count".

## Gates (lane, final head)
- typecheck green; eslint + prettier clean on touched files (incl. manifest, snapshot); `regen-shared --check` current; `expected-red validate` OK (3889 entries / 335 manifests); expected-red-live-target 13/13 (CLASSIFIED 1236 -> 1237).
- PostgreSQL `staff-published-assignment.test.ts` 3/3 (721 s whole file locally; journey 416 s; estimate kept at 840 s, ceiling 1100 s).
- Unit: staff-role-terms + staff-role-selection + customization-upgrade + learn-tour 126/126.
- Schema snapshot: only the two 0184 function definitions regenerated (staff_release_terms, staff_narrow_role_holders); local-only attest_booking ordering hunks not kept.
- NOT verified: full CI, Playwright suites beyond this file, Docker-cleanup/lock-wait tests (need real Docker / non-root).

## Test it yourself
1. As the owner, Customize a record; under "Staff role" name it "Stock count desk", tick create and read on inventory transactions, Preview: exactly those two; "Nobody holds it until an owner assigns it."
2. Save, Send for review. A second person on Decisions sees the exact permissions and "Nobody who holds this role now loses anything when this goes live." and confirms with a passkey; the owner is refused.
3. After go-live assign it on Decisions to an employee: create and read only, in that company only.
4. Rename nothing, untick read, tick update, Preview: "When this goes live, 1 person who holds this role loses: read". After approval and go-live the employee can no longer read and did not gain update.
5. Revoke: the employee can do nothing.
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "ROLE-PUBLISH-SIGNED-1",
  "base": "357561176e49d9221cf1c4949e28b3ce22f8dc66",
  "head": "93d74a7f1ef67ceb177596ceb9cc3e59c1840344",
  "changedPaths": ["apps/api/src/pilot-composition-root.ts", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/staff-role-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0195_staff_review_without_storage.sql", "db/schema.snapshot.json", "docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/staff-role.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/staff-role-selection.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-refund-draft.ts", "packages/postgres-provider/src/staff-role-draft.ts", "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILDER-AI-REVIEW-1.expected-red.json", "test/evidence/BUILDER-REFUND-SCREEN-1.expected-red.json", "test/evidence/BUILDER-REFUND-SUBMIT-1.expected-red.json", "test/evidence/BUILDER-REVIEW-1.expected-red.json", "test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-browser-fixture.ts", "test/helpers/staff-planning-session.ts", "test/postgres/staff-published-assignment.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/learn-tour.test.ts", "test/unit/staff-role-selection.test.ts", "test/unit/staff-role-terms.test.ts"],
  "symbols": [{"path": "packages/customization/src/apply/staff-role.ts", "name": "saveStaffRole"}, {"path": "packages/customization/src/apply/staff-role.ts", "name": "undeclaredStaffRolePermission"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "composeStaffRole"}, {"path": "packages/customization/src/staff-role-selection.ts", "name": "staffRoleChoices"}, {"path": "packages/customization/src/render.ts", "name": "staffRoleLines"}, {"path": "packages/postgres-provider/src/staff-role-draft.ts", "name": "staffRoleDraft"}, {"path": "packages/postgres-provider/src/staff-role-draft.ts", "name": "heldScopes"}, {"path": "packages/postgres-provider/src/customization-service.ts", "name": "undelegablePermission"}, {"path": "packages/postgres-provider/src/composed-application-runtime.ts", "name": "insertReleasePreparationWithoutStorageTransition"}, {"path": "apps/web/src/app-server.ts", "name": "previewRole"}, {"path": "apps/web/src/component-registry.ts", "name": "renderRoleSlot"}, {"path": "apps/web/src/component-registry.ts", "name": "roleTerms"}, {"path": "test/helpers/staff-planning-session.ts", "name": "planningSessionFor"}]
}
```
