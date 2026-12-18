FIX LANE ROLE-PUBLISH-SIGNED-1. Continue branch packet/ROLE-PUBLISH-SIGNED-1 from its current tip (git fetch origin; git switch packet/ROLE-PUBLISH-SIGNED-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L6.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (short round). (1) D3: an author who is a member of ONE company may compose and delegate roles for that company only (same-company rule); environment-wide membership is not required. Never across companies. Test both directions. (2) The preview and the reviewer's text both state the number of holders affected; if the holder count cannot be read, the preview refuses to render the 'nobody loses anything' sentence and says the count is unavailable. (3) Restore a positive test for a role published on a release with no storage change (the reason the migration exists). (4) Fix the two misdeclared controls so each reds at its declared assertion. (5) Update the record (D3, D6, head). Do not attempt product wiring of the Builder draft/review functions; a later lane does that.

===== REVIEW =====
VERDICT: REVISE ecce2e1a65d050fbd127488af042c045c5a3e573
TIP CHANGED WITHIN THE LAST 15 MINUTES: ecce2e1a6 was committed 2026-12-18T09:27:05Z and fetched at 09:33Z; the lane may still be committing, so re-check the tip before acting on this file.

Re-review of packet/ROLE-PUBLISH-SIGNED-1 (permissions). Reviewed tip ecce2e1a65d050fbd127488af042c045c5a3e573: first d2a9d3ee6 in full (diff 395a9e9bd74a6443ccab3d082df68b5f8345dc28..d2a9d3ee6, 7 commits, 22 files), then the one later commit ecce2e1a6 (test and manifest only: the narrowing step is now a mixed change, and the "nobody gains" control was replaced). Read-only: nothing was run; every statement is from reading code at the tip, not the record.

Plainly: NO path was found that grants or exercises more authority than declared, crosses a company, or skips the review. The earlier REVISE reason (S1) is really fixed. This REVISE is a short, test-side round: one preview sentence that can state the opposite of what will happen, one test path that was lost, two controls that do not red for the reason they declare, and a record that was never updated. Expect under a day. If the orchestrator prefers to land these at integration instead, nothing below blocks on a production exploit.

You are the fix lane. Continue branch packet/ROLE-PUBLISH-SIGNED-1 from its tip (never rebase or force-push). Briefs: `git show origin/claude/lane-briefs:lane-briefs/L6.md` and `lane-briefs/ROLE-PUBLISH-SIGNED-1-fix.md` (rules, PostgreSQL recipe, gates, record format, four orchestrator rulings). Do not weaken any test, control or limit.

## Silent defects

S1 (low-medium, production). The author's preview says nobody loses anything when the count was never asked for.
- Where: apps/web/src/component-registry.ts `roleTerms` (`losses && losses.people > 0 ? ... : '<p>Nobody who holds this role now loses anything.</p>'`); packages/postgres-provider/src/staff-role-draft.ts (`if (composed.terms.revises && drafts.losses)`, `losses` optional); apps/api/src/pilot-composition-root.ts (`staffRoleHolderLosses?` optional, spread only if present).
- Scenario: an entry point wires `draftStaffPreview` and `prepareStaffReview` but not `staffRoleHolderLosses` (the three are independent options; apps/api/src/staff-main.ts wires none today). An owner narrows a role held by 40 people; the preview reads "Nobody who holds this role now loses anything"; at go-live the trigger in 0184 narrows all 40.
- Fix: make the count mandatory wherever the role composer is wired (one required dependency, or refuse to build the role draft without it), and print the "nobody loses" sentence only for a counted zero. Test: with a holder present and a narrowing previewed, the sentence must not appear; add an expected-red control on the condition.

S2 (medium, weakened test). The path migration 0184 was written for is no longer tested.
- Where: test/postgres/staff-published-assignment.test.ts. The new step "L1: the company already runs an owner-built field" publishes a custom field BEFORE the first role is composed, so every role in the journey now has a storage plan and a PREPARED generation. No test anywhere submits a role on a preparation with no plan (this file is the only postgres test that composes a role).
- Consequence: the rewritten `OR (x.terms->0->'change'->>'kind'='saveStaffRole' AND p.transition_plan_digest IS NULL ...)` branch of `north_star_internal.staff_release_terms` and the `if (withoutStorage)` branch of `prepareStaffReview` (customization-service.ts ~3105) have no positive test. A blank company (the first thing a new owner has) could lose the ability to send a role for review and everything stays green. At 395a9e9bd this was the tested path.
- Fix: compose, approve and activate the first role BEFORE the field (assert its preparation has `transition_plan_digest IS NULL` and no generation), then publish the field and keep the later roles (widen, narrow, AI) on the storage release. Add an expected-red control that breaks the no-storage role branch (for example replace `p.transition_plan_digest IS NULL` in that branch with `false`) killed by the first role's "Sent for review"/terms assertion.

## Controls that are not genuine as declared

C1. `role-narrowing-gives-added-permission` (replaced `role-widening-widens-holders` in ecce2e1a6; the only control on "nobody gains"). The new mutation (`kept:=h.grants;` after the CONTINUE line) is a good one: the trigger completes and the holder really lands on the new version with the added permission. But the declared message is not the first failure: test/postgres/staff-published-assignment.test.ts has `assert.notEqual(narrowedTo, narrower.version)` with NO message just before the `available(...)` assertion that carries "a narrowing gave its holder an added permission". Under the mutation `narrowedTo` equals `narrower.version`, so the unmessaged notEqual reds first. Give that assertion the declared message (or its own, and declare that), then measure. Also: the test no longer proves that a PURE narrowing lands exactly on the catalog version (`to_role_version = narrower.version` was replaced); keep one assertion of that, for example in the S2 reordering or as a second narrowing.
C2. `storage-change-prepared-without-storage`. With `withoutStorage = true`, `insertReleasePreparationWithoutStorageTransition` (composed-application-runtime.ts:2710) has no storage check of its own, so the field is most likely "Sent for review" and the first red is the later "the field was not prepared for review", not the declared message. Measure and declare the real first failure.
- Record the measured output of every new control in the record; none is recorded at this tip.

## Record (required by the fix brief, not done)

docs/execution/packets/ROLE-PUBLISH-SIGNED-1.md is byte-identical to 395a9e9bd and contradicts the code: status line, record-claim head, D3 (old rule), D6 ("gets an eval-case exception": removed), claim 3 (draft checks "twice": once now), "nobody holds a changed role until assigned" (holders are now narrowed), changedPaths, gates. Rewrite: line 3 exactly `Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)`; final head; each review item -> change; the four rulings as taken; gates with counts at the final head; and state these:
- callers of `service.draft` without an actor are the operator/local-demo path (earlier L6);
- narrowing fires on every verified activation: retiring a permission narrows too, a rollback to a narrower release narrows, a rollback to the wider one returns nothing;
- delegation is not re-checked between approval and go-live; an assignment decided on the wider version while a narrowing activates is corrected only at the next activation;
- `north_star_internal.staff_role_narrowings` has no reader (owner-only, no GRANT, no RLS): name what will show it to an owner;
- `staffRoleHolderLosses` reads counts through the admin pool behind `isStaffRequest`.
Also fix the stale header comment in packages/customization/src/apply/staff-role.ts ("a new version that nobody holds until an owner assigns it again").

## Low (fix if cheap, else state)

- `kept` uses `h.grants @> jsonb_build_array(pair)`; jsonb containment ignores order inside the pair. Harmless with real ids; an exact pair comparison is tighter.
- Not pinned, each behind a pinned layer: `m.legal_entity_id IS NULL` in 0184's re-check and in the composer's `held` query; `await delegable(confirmable.rows[0]!)` on the AI branch.
- postgres-107 estimate 840 s in one file against the 1100 s ceiling; S2 adds to it.

## Verified fixed from the first review (no action)

- S1: 0184's no-storage branch is bound to `kind='saveStaffRole'`; TypeScript gate kept; `staff-review-without-storage-any-kind` is genuine (the test shapes a null-plan addField preparation in a rolled-back transaction and asks the function directly).
- C1(a)/(b): one in-lock draft check, one submission check on both channels; both tested and pinned (`role-submitted-after-author-lost-permission`, `role-draft-delegation-check-removed`).
- L1 storage journey (but see S2), L2 (terms re-check the author; approval refused through 0163's claim guard), L3/D3, L4 notice, L5 AI-drafted role reopens, reuses the same patch id and is submitted through the fresh-confirmation branch with the byte-for-byte check under the lock.
- Self-approval matcher, post-revoke message, `CLASSIFIED` 1229 -> 1236, D6 exception removed (scored case SR01 instead; no new AI exception).
- Re-pointed BUILDER-AI-REVIEW-1 / BUILDER-REVIEW-1 / BUILDER-REFUND-* controls: same protection removed as before, none weaker.
- Pure widening still moves nobody (asserted with its own message at the widening step; kept equals held, so the trigger skips the holder).
- Genuine by reading: `role-delegable-from-another-company`, `role-reviewable-after-author-lost-permission`, `role-holders-not-narrowed`, `role-activation-grants-author`.
- Narrowing trigger against 0118: same pair shape, version formula and ordering as the catalog (a pure narrowing lands on the catalog version); role inserted before grants (seal trigger quiet); old membership revoked before the new insert (one-active-assignment index holds); policy epoch bumps through 0025's triggers; `kept` ⊆ `held`, so nobody gains; receipts are insert-only, so INSERT-only firing is complete.

## Migration 0184 lines (exact; clean)

- `staff_release_terms`: `CREATE OR REPLACE ... LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp`; not SECURITY DEFINER; owner and ACL unchanged.
- `staff_narrow_role_holders()`: `LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp`; every relation and function schema-qualified. `staff_role_narrowings_append_only()`: plpgsql, same search_path, not definer.
- `REVOKE ALL ON FUNCTION` both `FROM PUBLIC`. No GRANT anywhere. Table: owner `postgres` only; append-only on UPDATE, DELETE, TRUNCATE.
- Number 0184 is taken on trunk: renumbered at integration (seven manifest entries name the file: five here, two in BUILDER-REVIEW-1). Not a defect.

## Rulings for the owner

- D3 was built as "held through an environment-wide membership only". Stricter than the ruling's words: someone who holds permissions only inside one company can compose no role at all. Safe; confirm it is intended.
- Narrowing takes one author and one approver and then removes access from every holder in every company. That is the ruling; only the author's preview states the count, the reviewer's text says "people who hold it lose what it removes" without a number.

## Generic?

Yes: any declared permission of any owner-built record, both channels, ordinary draft/review/approval/activation.

## Can an owner do this from the product today?

No, part is still an engine: apps/api/src/staff-main.ts starts the app without `draftStaffPreview`/`prepareStaffReview`/`staffRoleHolderLosses`, so the composer renders only in the test fixture; the owner's author grant is test-only setup and go-live is still a service call.

## Framing

The template's "weaken an existing test, control or limit" clause is what makes S2 and C1 count; without it this tip reads as ACCEPT with a follow-up list. No finding here is an authority leak.
