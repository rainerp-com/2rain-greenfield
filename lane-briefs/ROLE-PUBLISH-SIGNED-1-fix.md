FIX LANE ROLE-PUBLISH-SIGNED-1. Continue branch packet/ROLE-PUBLISH-SIGNED-1 from its current tip (git fetch origin; git switch packet/ROLE-PUBLISH-SIGNED-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L6.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (owner delegated; record as taken): (D3) a permission is delegable by a person only if they hold it in THE SAME company the role is assigned in; (D6) remove the eval-case exception: no new AI authoring exceptions; (narrowing) publishing a narrower version of a live role narrows current holders too, at activation, with an audit row per holder, and the preview says how many people lose what; (AI draft) a role drafted by the AI can be opened and sent for independent review by the signed-in owner like any other draft. The storage-plan point is the REVISE reason: staff review of a patch with no storage plan must be limited by the database (in the migration) to the kinds that genuinely have none, not by one TypeScript line; pin it with a control.

===== REVIEW =====
VERDICT: REVISE 395a9e9bd74a6443ccab3d082df68b5f8345dc28

Review of packet/ROLE-PUBLISH-SIGNED-1. Reviewed tip 395a9e9bd74a6443ccab3d082df68b5f8345dc28, merge-base 357561176 (expected). Read-only review: no test was run; every statement is from reading the code at that SHA. No exploitable grant-widening path was found at this tip. The REVISE rests on S1 alone: one existing database limit is weakened and nothing pins what replaced it. C1 is a control gap on the packet's own hard line (the brief's four named controls were all delivered); close it in the same round. Both are small.

Continue the branch from its tip; never rebase or force-push. Keep the original brief's rules (`git show origin/claude/lane-briefs:lane-briefs/L6.md`).

## Silent defect

S1 (medium). Migration 0184 removes the database's "a staff-reviewed change needs prepared storage" rule for every patch kind, and nothing pins the one TypeScript line that now holds it.
- Where: db/migrations/0184_staff_review_without_storage.sql, the new `OR (p.transition_plan_digest IS NULL AND NOT EXISTS (... generations ...) AND p.created_at > ...)` branch of `north_star_internal.staff_release_terms`; packages/postgres-provider/src/customization-service.ts:2982-2986 (`withoutStorage = storageElements(candidate.compiled).length === 0; if (withoutStorage && record.kind !== 'saveStaffRole') throw unavailable()`) and the `if (withoutStorage)` branch at ~3059.
- Why it matters: the activation kernel decides whether storage must be ready from the approval's plan digest only (`awaitsStorage`: `transition_plan_digest === null` -> no storage check, release-activation-service.ts:257), and `#activate` skips the storage worker when the digest is null. Before 0184 the database refused to show a reviewer (and `staff_review_claim` refused to record an approval for) any single-patch staff preparation without a PREPARED, unexpired generation. After 0184 any patch kind with a null plan is reviewable and approvable.
- Failing scenario: a later edit makes `withoutStorage` true for a storage-bearing change (or drops the kind test). An `addField` is submitted on the no-storage preparation, a second person approves it, and it goes live with no table or column prepared. Every test and control on this branch stays green.
- Fix expected (choose one, say which in the record): (i) bind the new SQL branch to the change it was added for, e.g. add `AND x.terms->0->'change'->>'kind'='saveStaffRole'` inside the new `OR (...)` branch (the terms already carry the patch payload), and keep the TypeScript gate; this names one patch kind in SQL, which the next no-storage kind will have to extend. Or (ii) leave the SQL generic and pin the TypeScript gate. Either way add expected-red controls (one per condition you rely on), each killed by a test that submits a storage-bearing staff change and asserts it is not reviewable without a prepared generation. Regenerate the snapshot hunk if the SQL changes.

## Required control gap

C1 (control gap on the hard line "only permissions the author is allowed to delegate"; not a defect at this tip). Three of the four delegation checks can be deleted with everything green.
- Where: customization-service.ts `undelegablePermission` callers: `#draft` before the lock (~2434), `#draft` inside the lock (~2542), `prepareStaffReview`'s `authorize` (~2892); plus `composeStaffRole`'s `held` test.
- The journey's direct `f.review.draft` call is stopped by the first check; the Builder case is stopped by the composer. The in-lock check and the submission check are never the deciding one, and no expected-red control names delegation at all.
- Failing scenario: the author's grant is revoked between preview and save, or between save and "Send for review". With the in-lock or submission check deleted, the role (with a permission its author no longer holds) is saved or sent to the reviewer, and no test notices.
- Fix expected: two tests, each with a control. (a) Draft a role, revoke one of its permissions from the author, then submit with the review token: expect `CUSTOMIZE_ROLE_NOT_DELEGABLE` and no preparation row; control deletes the `authorize` check. (b) Revoke between the pre-lock check and the lock (the fixture's `beforeWriter('save')` hook runs before the writer; if no hook reaches between the two checks, delete the redundant pre-lock check instead and keep the in-lock one as the single enforcement, pinned by a control).

## Lower severity (fix or state in the record)

L1. The journey proves only a company whose release has no module storage at all. `storageElements(candidate.compiled)` is the whole candidate's storage, not this change's. Once any owner design with storage is live (the purchase journey's supplier bill, for example), a role goes down the `#prepareStorage` path with an unchanged plan, and at go-live through the storage worker. That is the normal case for the program goal and it is untested. Add a journey step: publish one custom field, then compose, approve, publish and assign a role. If `materializer.prepare` refuses an unchanged plan, that is a real blocker to fix here.

L2. Delegation is checked at draft and at submission, not at approval or go-live. An author who loses a permission inside the 23-hour window still gets the role published. The assignment ceiling (`staff_membership_within_ceiling`, 0118) limits who can hand it out, so this is low; state it in the record or re-check in `staff_release_terms`.

L3. `undelegablePermission` and the composer's `held` query ignore company: a permission held in company A counts everywhere. Roles are environment-wide and assignment is ceiling-checked per company, so this is consistent; say so in the record (D3 does not).

L4. Role key is derived from the name (`staffRoleKey`), so a name that normalises to an existing selectable role's key revises that role: "Mechanic Driver" rewrites and renames the shipped "Mechanic/Driver". The preview and the reviewer's text do show "Changes the staff role ... renames it from ...". Make the Builder say "This changes the existing role X" before the permission list, and test it.

L5. An AI-drafted `saveStaffRole` cannot reach staff review: `prepareStaffReview`'s other-channel branch admits only `conversationalAi` + `changeSet`, and `saveStaffRole` is not a change-set member. The drafter is offered the kind, but for a signed-in owner the draft is a dead end. Either admit a confirmed `conversationalAi` `saveStaffRole` through the same fresh-confirmation rule (with the delegation check), or record plainly that AI drafting of roles is not yet usable by a signed-in owner.

L6. Callers of `service.draft` without an actor (apps/api/scripts/customize-cli.ts:81, apps/web/src/customize-screen.ts local-demo paths) run the delegation check against the service's own identity, and `checkStaffAuthor` does nothing for a non-staff context. That is the operator/local-demo path, not a signed-in owner; say so in the record.

## Announce-themselves (one line each)

- No reader-rung numbers are claimed. The Customize-author permission is `northstar.runtime:permission.customize_author` (0040), so a composed role can never hand out authoring; staff management is likewise runtime-only.

- test/architecture/expected-red-live-target.test.ts `CLASSIFIED` is still 1229 although this manifest adds two migration-targeted entries (0092, 0118); the record does not list that test as run. Run it and regenerate.
- Migration number 0184 is the next free on batch-240 today; it will be renumbered at integration if another packet takes it. No GRANT/REVOKE/SECURITY DEFINER lines; `SET search_path = pg_catalog, pg_temp`; `CREATE OR REPLACE` keeps owner and privileges. The body differs from 0163 only in the new branch (checked by diff).
- postgres-107 estimate 430 -> 770 s in one file; near the 1100 s ceiling on a slow runner.
- Activation in the journey is still `f.review.activate(patchId)` (gap c); it should move to the OWNER-ACTIVATION-1 worker pass when both are integrated.

## Controls

- `role-undeclared-permission-accepted`: genuine, unit level only (apply layer).
- `role-self-approval-accepted`: genuine in effect, but the test's `assert.rejects(..., 'message')` has no matcher, so any rejection (an expired identity session, for example) passes the test. Add `/separate approver/u` as OWNER-ACTIVATION-1 does.
- `role-access-kept-after-revoke`: mutation is right; `expected` is the generic "Expected values to be strictly deep-equal", which any earlier deep-equal failure also matches. Give the post-revoke assertion its own message and expect that.
- `role-usable-in-another-company`: genuine, but it pins existing company scoping in current-policy.ts, not anything this packet added.
- Missing: any control on delegation (C1), on the no-storage gate (S1), on "composing or approving grants nothing", and on "widening does not widen holders".

## Generic?

The patch kind is generic (any declared permission, any owner-built record's permissions, nothing industry-specific) and the Builder path is the ordinary draft, review, approval and activation. It is not yet generic across channels: an AI-drafted role cannot be sent for review by a signed-in owner (L5), and the proven path is a company with no owner-built storage (L1).

## Framing

The template's question list steered S1: "weaken an existing limit" is why a change with no exploit at this tip is rated medium. Without that clause this packet would read as ACCEPT with a follow-up list.
