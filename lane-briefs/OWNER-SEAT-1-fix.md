FIX LANE OWNER-SEAT-1. Continue branch packet/OWNER-SEAT-1 from its current tip (git fetch origin; git switch packet/OWNER-SEAT-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L9.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
THIS LANE NOW OWNS TWO PACKETS. First merge origin/packet/STOCK-ACCOUNT-SETUP-1 (tip 66bd4f966; its brief is lane-briefs/L10.md and L10fix.md) into packet/OWNER-SEAT-1 (never rebase), resolving the shared migration number (both claim 0184: keep yours, renumber the other to the next) and the CLASSIFIED re-pins. Both reviews follow; fix both. ORCHESTRATOR RULINGS (owner approved the two base rulings on 2026-12-18; the rest are delegated; record as taken): (1) 'set up stock accounting' is a separate permission that NO role gets implicitly: 'all' (Admin, the demo manager, any published role using all) EXCLUDES explicit-only permissions, enforced in staff_selected_grants with a control; (2) the owner seat at install names it explicitly, so the owner can set up stock accounting with no operator step; (3) the seat also includes permission.customize_author and permission.books_configure, so those are no longer fixture/operator grants; (4) the seat's reviewer flag must mean design review only: if the generic approver flag also unlocks platform release approval and workflow retry, split it or gate those two separately, with a control; (5) price-list override permissions stay in the seat (the owner holds every installed permission). Restore the deleted negative test: an owner WITHOUT eligibility cannot assign, and keep both BUILDER-STAFF-ASSIGN-1 controls killing it. Write the ADR-0081 amendment as accepted (owner approved), not pending. Replace the three message-only stock controls with ones that prove the harm. Then retire every from-blank debt this removes (see origin/packet/FROM-BLANK-JOURNEYS-1 test/helpers/from-blank-debts.ts: operatorGrantsOwnerInstalledPermissions, operatorGrantsCustomizeAuthor, operatorGrantsTemporaryBookkeeper, operatorDesignatesStockAccounts, operatorDesignatesCostOfSales, operatorEnablesStockBooksRoute) by merging that branch too and deleting the debt lines the journeys no longer need; say which remain and why.

===== REVIEW =====
VERDICT: REVISE f756cdaf3cab6a7048073e3e8282d1a180daa3e8

Review of packet/OWNER-SEAT-1 at f756cdaf3cab6a7048073e3e8282d1a180daa3e8, merge-base 357561176e49d9221cf1c4949e28b3ce22f8dc66. Read-only review of the code; nothing was run. Migration number 0184 is provisional and collides with STOCK-ACCOUNT-SETUP-1's 0184; both packets re-pin `CLASSIFIED` (this one 1229 -> 1232). The record-claim head is e9664ece7, one commit behind the tip (the tip only adds the CI tier line).

Framing note: the template's list did not steer the result. The blocking item is a weakened existing control, which the list names; the rest comes from reading what "release approver eligibility" is used for elsewhere.

You (the fix lane) have not seen this review. The seat itself is sound. Do BLOCKING 1; do the small items under "Also do"; answer the "Rulings" section in the record; LOW items are optional.

Template checks. Migration 0184 privilege lines read exactly: `platform.capability_engine_grants` has REVOKE ALL from PUBLIC, north_star_runtime, north_star_workflow_worker and north_star_identity and no grant (0184:17; no RLS, classified tenant-independent in the manifest, correct for a migration-defined catalog). `staff_owner_seat_sync`, `staff_owner_seat_on_verified` and `platform.staff_seat_owner` are SECURITY DEFINER with `search_path=pg_catalog,pg_temp`; the other new functions are not definer and set the same search_path; every new function is REVOKE ALL FROM PUBLIC (0184:174-181) and none is granted to any role. docs/architecture/posting-kernel-guarantees.md was NOT read: nothing here posts money. Generic: the seat and the role engine grants are derived from the published design and a capability-keyed table, so they cover any owner-built record's permissions with no per-feature code; the `reviewer` kind is one more row in the generic decision registry. Line numbers marked "~" come from output without numbering.

## What the seat grants, exactly (verified in the code)

`platform.staff_seat_owner(t,e,p)` (0184:124-135), called once from `bootstrapStaff` (apps/api/src/staff-identity.ts:405) inside the install transaction:
1. One eligibility event: `set_release_approver_eligibility(t, p, true, <system principal>, ...)`. Tenant-keyed (the table has no environment column).
2. `staff_owner_seat_sync(t,e)` (0184:101-113): for the `staff-owner` role of that tenant and environment only, inserts `staff_selected_grants(verified design, "all", manage=false)`:
   - the three runtime boundaries (semantic query, semantic operation, legal-entity read scope);
   - every permission of the verified design with `lifecycle='active'`;
   - the ledger engine grants reached by a non-retired operation or query of those permissions, from `platform.capability_engine_grants` (today at most books_configure, books_close, books_reopen, journal_read, journal_post).
   Not granted: `staff_company_manage` (manage=false), `customize_author`, AI-employee management, tax catalog, address connector. Nothing outside the installed design's own permissions and the engine grants its operations need. The journey test asserts the seat equals that set exactly (staff-owner-seat-journey.test.ts "the owner seat").
3. The same sync runs on every `SWAPPED_VERIFIED` receipt (trigger 0184:115-120). Add-only (`ON CONFLICT DO NOTHING` on the (tenant, environment, role, permission) key): a revoked row stays revoked; a permission retired from the design stays on the seat.

Re-run and second owner: refused. `staff_seat_owner` needs a live tenant-wide `staff-owner` membership AND `staff_accounts.status='pending'` AND no eligibility event for that principal; it has no GRANT (owner of the function only); `bootstrapStaff` holds the environment row FOR UPDATE and refuses when any staff account exists; the recover path does not call it. Nothing else inserts a `staff-owner` membership. Self-assign (0118:70) and self-review (0184:141,152,166) are refused in authority, terms and consume. Tenant scope: the sync's only tenant protection is the predicate at 0184:110 plus `staff_verified_app(t,e)`; the function is SECURITY DEFINER, so that predicate is load-bearing (the control for it is genuine).

## BLOCKING 1 — two existing controls are orphaned and the eligibility requirement lost its only negative test

test/postgres/staff-published-assignment.test.ts: the first test was renamed (`a signed-in owner without grant authority cannot assign...` -> `a signed-in owner seated at install assigns..., never to themself`) and the assertion `the owner was offered company roles without grant authority` was deleted. test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json still names the old test in both entries and the deleted message in the first:
- `staff-assign-owner-eligibility` (mutation: 0118:84 `RETURN kind='revoke' OR COALESCE(...)` -> `RETURN true OR ...`) now has no test that dies for it. test/helpers/expected-red.mjs fails it with "kills names ..., which does not pass with production restored", so the control is dead rather than green, but the protection it guarded is now untested.
- `staff-assign-verified-revoke` still has its assertion in the renamed test but names the old title.

Failing scenario: someone later changes 0118:83-85 so a staff owner may grant without eligibility (for example an owner whose eligibility was withdrawn). The deleted assertion was the only negative for that branch I found: staff-company-memberships.test.ts makes its owner eligible first (~line 126), and no other manifest names the removed text.

Fix expected:
- Re-point both entries at the renamed test.
- Restore the negative: in the same test (or the boundaries test), an owner whose latest eligibility event is `false` (write one with `set_release_approver_eligibility(..., false, ...)` as disclosed fixture state) is refused `/company-roles` and `/review` for kind `grant`, with the original message, and make `staff-assign-owner-eligibility` kill on it. Run both controls red.
- I swept every string literal this packet removed from test/postgres and test/helpers against test/evidence: only the two BUILDER-STAFF-ASSIGN-1 entries are affected. No further sweep is needed.

## Also do (not blocking; each announces itself)

- The brief's three controls exist. One more is worth adding: the trigger sync (0184:115-120) is the only thing that keeps the seat equal to a newer verified design, and `owner-seat-sync-at-install` only removes the bootstrap call. A control that drops the trigger body's `PERFORM` should go red on the journey's `the re-synced seat` (without it the owner holds less, not more).
- The owner has approved the ruling (you were told to write "pending"; that is now out of date). The ADR amendment (docs/decisions/ADR-0081..., "proposed, owner approval pending"), 0184:1 and record line 5 still say pending. Update all three.

## Rulings for the owner that the packet made (state each in the record; do not change code unless told)

1. "Licence to assign roles" and "design reviewer" are both the generic release-approver flag, and that flag is read by much more than role assignment and design approval. `release_approver_eligibility_events` is consulted by: `staff_require_decision_authority` (0156:517-528) for decision kinds `release` (approve a platform release), `customize` (approve a design) and `retry` (retry a suspended workflow, any company); workflow approval tasks (0046 ~140, 0070 ~568, together with the operation's permission); workflow retry/cancel (0054 ~154, which goes on to require a suspended run and, for retry, the stale-release-pin reason; I did not read every further check in those functions); `staff_can_manage` (0047 ~133). So, subject to those functions' other checks:
   - the owner, from install, can approve any release or design they did not author, retry or cancel suspended workflows, and, holding every permission through the seat, decide workflow approval steps;
   - a person the owner names "design reviewer" (label 0184:185, terms show only `reviewer: true`) also passes the eligibility half of release approval and workflow retry in every company, with only the bare staff-member membership.
   The brief asked for exactly this mechanism, so it is not a defect of the lane, but the label and the decision terms under-declare what is granted. Recommended: the review terms for kind `reviewer` list what the flag unlocks, and the ADR amendment says so in plain words. A narrower reviewer-only flag is a separate packet.
2. Independent approval now rests only on "maker is not approver" (0092:25-26). The owner is an approver by default; if a design drafted at the owner's request is recorded with another maker (an AI employee, a service principal), the owner can approve it. Not verified here; state who the maker is for an AI-drafted design.
3. Add-only seat: a permission the design retires, and its engine grant, stay on the owner role. The brief said "everything in the currently verified design". Accepted in the record as a decision; make sure the ADR says "add-only" (it does).
4. Owners installed before this migration are seated silently at their next verified activation (the trigger does not care how the owner was created) but never receive the licence, and no backfill exists. Pre-tenant this is moot; say so.
5. `customize_author` is still a fixture grant in the journey whose title says "with no fixture grant" (the record discloses it). The owner cannot open the Builder without it. Rename the test or ask for the ruling.
6. The seat's "all" includes `custom_<record>_lines_catalog_override` permissions when an owner-built priced document declares one. Holding that row lets a person type a price that differs from the price-list winner (module-runtime-interpreter.ts:4361-4362 `authorizeOverride`). The local demo deliberately withholds it from both demo roles (composed-application-runtime.ts ~1198-1200, "an override evaluator, never a grant"); the old staff fixture granted it, and 0118's "all" already gave it to Admin. So the seated owner may override list prices from install. Probably intended for an owner; confirm, or filter it in `staff_selected_grants`.
7. Published roles now carry engine grants (the Admin "all" role gets books_configure, books_close, books_reopen, journal_read, journal_post for its company). Asked for by the brief; it is also the path by which STOCK-ACCOUNT-SETUP-1's `stock_setup` would reach every "all" role, see cross-packet.

## LOW (silent but small)

- 0184:153-157 `staff_reviewer_target` requires `status='active'`, so the owner cannot remove the reviewer flag from a deactivated person; it survives reactivation. Allow `remove` for any existing account.
- Eligibility is per tenant, the seat per environment: the owner of a second environment of the same tenant (staff-signin.test.ts bootstraps one) becomes a tenant-wide approver. Harmless while a principal lives in one environment; record it.
- 0184:66-67,72-73 select engine grants through any operation that is not `retired` (draft or deprecated included) while permissions must be `active`. Same rule as `capabilityEngineGrants` (capability-operation-executor-factory.ts:210-216), so parity holds; note it.
- The sync inserts rows inside the activation's verification transaction, which bumps the policy epoch (0025 `bump_current_policy_epoch`) and fires `ai_refuse_policy_write` (0156:455-463, statement level, fires even with zero rows): an activation whose transaction runs as an AI employee principal would now fail with `ai_employee.ownPolicy`. Loud, not silent; confirm no activation path runs under an AI principal.
- `platform.staff_seat_owner` checks no trusted tenant setting and relies on having no GRANT. Keep it ungranted at integration; add a comment saying so.

## Announce-themselves (one line each)

- Migration 0184 collides with STOCK-ACCOUNT-SETUP-1's 0184; `CLASSIFIED` re-pinned by both.
- `staff_seat_owner` has no GRANT: confirm the role behind `STAFF_INSTALLER_DATABASE_URL` (apps/api/src/staff-main.ts:141) owns it or is superuser, or the install fails at the new call. Tests use the superuser pool, so they do not show this.
- The parity test in staff-owner-seat-boundaries.test.ts goes red when STOCK-ACCOUNT-SETUP-1 merges until `ledger_stock_setup` is added to the table and the mirror.
- X42-S2's two catalog controls were re-pointed from 0118 to 0184; correct (0184 holds the live definition) and both still remove the protection they name.
- `staff_role_catalog` is now a non-definer function calling two functions revoked from PUBLIC and reading a revoked table; all three callers run inside SECURITY DEFINER platform functions, so it resolves as the owner. Keep it that way.
- Not run in the lane: Docker-only architecture tests, full CI.

## Controls (test/evidence/OWNER-SEAT-1.expected-red.json)

- `owner-self-assign-refusal`: genuine (removes 0118:70; the boundaries test dies on "the owner may assign a role to themself").
- `owner-seat-tenant-predicate`: genuine (the other tenant has an owner and no verified design, so only the removed predicate can seat it).
- `owner-seat-sync-at-install`: genuine but it is an "it works" control, not a harm control: without the sync the owner holds less, not more.
- Missing: the trigger re-sync (see "Also do"); the self-reviewer refusal (0184:141 `p=ids[1]`, asserted in the boundaries test but no control removes it); the reviewer consume's `subject=proof.principal_id` check.
- Broken by this packet: both entries of BUILDER-STAFF-ASSIGN-1 (BLOCKING 1).

## Cross-packet (also written in STOCK-ACCOUNT-SETUP-1.r2.md)

The owner ruled that "set up stock accounting" is a separate permission granted to no role implicitly. When `ledger_stock_setup` is added to `platform.capability_engine_grants`, `staff_selected_grants(...,'"all"',...)` hands ledger `stock_setup` to the owner seat (intended) AND to every published role with `applicationPermissions: "all"` (Admin; not intended). `staff_selected_grants` needs an explicit-only notion (recommended: an `explicit_only` column on `platform.capability_engine_grants`, mirrored in `CAPABILITY_ENGINE_GRANTS` and `staffRoleGrants`): for a role, "all" skips an explicit-only capability's app permission and engine grant unless the role's array names the permission; the seat keeps it. Build it in whichever of the two packets integrates second, with a test that an "all" role is refused by `platform.ledger_apply_stock_setup`.

===== SECOND REVIEW: STOCK-ACCOUNT-SETUP-1 (merge that branch in; fix it here too) =====
VERDICT: REVISE 66bd4f9668c38deb33da0c1a299e094ad1c3ae92

Re-review (round 2) of packet/STOCK-ACCOUNT-SETUP-1 at 66bd4f9668c38deb33da0c1a299e094ad1c3ae92, merge-base 357561176e49d9221cf1c4949e28b3ce22f8dc66. Read-only review of the code; nothing was run. Migration number 0184 is provisional and collides with OWNER-SEAT-1's 0184; both packets also re-pin `CLASSIFIED` in test/architecture/expected-red-live-target.test.ts (this one 1229 -> 1238, the record says 1232 -> 1238).

Framing note: the template's question list did not steer the findings below; the one blocking item comes from the owner ruling ("separate permission, granted to no role implicitly"), not from the list.

You (the fix lane) have not seen this review. The database gate is sound and the earlier findings are fixed except as listed. The REVISE is mostly an integration condition (BLOCKING 1, part B, which only the orchestrator can close when this packet meets OWNER-SEAT-1) plus a small in-lane fix (BLOCKING 1 part A and BLOCKING 2). The LOW items are optional but cheap.

Template checks. Migration 0184 privilege lines read exactly: `ledger_apply_stock_setup` and `ledger_stock_setup_read` are SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, REVOKE ALL FROM PUBLIC, GRANT EXECUTE to `north_star_runtime` only (0184:214-218); `stock_setup_confirmed` is IMMUTABLE, not definer, revoked from PUBLIC with no grant; the three internal `stock_*` functions keep their existing revocations (nothing in the diff touches them). No table, policy or grant on a table is added. docs/architecture/posting-kernel-guarantees.md was NOT read: the packet adds no posting; the CAD 20 receipt in the test posts through the unchanged receipt path. Generic: the capability works for any released document action that posts stock (it names no module or entity; actions are found through `publishedPostingRoles`), so an owner-built receipt or sale is covered; it is deliberately not draftable or runnable by AI (person-only). Line numbers marked "~" below come from output without numbering.

## What the earlier review found, and its state at this tip

1. Confirmation binds the code, not the id: FIXED. `stock_setup_confirmed` (0184:21-32) and the loop at 0184:90-106 resolve by account id and refuse a changed code or name; the web Task confirms `prepared.inputs` (apps/web/src/surface-composition.ts:3821), which carry the tokens; the approval grant binds the same input (0074 `ledger_consume_grant`, `g.input IS DISTINCT FROM input`).
2. AI-employee pin: FIXED by outright refusal (0184:44, and the read at 0184:158). Not added to 0157's pin list, which is fine because the AI never reaches grant consumption.
3. Who receives the permission: NOT FULLY FIXED, see BLOCKING 1.
4. Read over-discloses: FIXED enough (no caller-chosen roles; three stock kinds only). Residual in LOW.
5. Cost of sales named with a receipt: FIXED in TypeScript (`stockSetup.notNeeded`, stock-setup-review.ts:254-258, run inside the write transaction by the executor). Residual in LOW.
6. Controls: mostly fixed, see "Controls".
7. Lock order: FIXED. 0184:78-86 takes pointer (FOR SHARE, via `ledger_boundary_access`), period-lock row, then `ledger_companies`, the same order as `stock_enrol_company` (0170 ~9,21-24).

## BLOCKING 1 — "explicit-role-only" exists only for one local-demo role; the published role path grants the permission implicitly through "all"

Owner ruling (approved 2026-12-18): a SEPARATE "set up stock accounting" permission, granted to no role implicitly.

What was built:
- A separate permission does exist at both layers: app `northstar.app:permission.bookkeeping_stock_setup` (packages/domain/src/bookkeeping/definition.ts:57,242-245) and ledger `northstar.ledger:permission.stock_setup` (ledger-capability-executor.ts:98-102). The SQL gate asks only for the ledger one (0184:66-67, 159). That half honours the ruling.
- `explicitRoleOnly` (capability-operation-executor-factory.ts:93, ledger-capability-executor.ts:263,692) is read in exactly one place: `provisionLocalDemoReleaseAuthorization` (composed-application-runtime.ts:1218-1242), where it filters the `local-demo-full-release` role. Nothing else consults it.
- The demo manager still receives it implicitly ("every binding", composed-application-runtime.ts:1244-1249; the test has to `revokeHeld` it at stock-account-setup.test.ts:506).
- The published staff role path ignores the flag. The shipped design has `{"roleKey":"admin","applicationPermissions":"all"}` (apps/web/release/app.authored.json staffRoles). `staff_role_catalog` (0118:40-42; in OWNER-SEAT-1 `staff_selected_grants`, `selection='"all"'`) selects every active permission, so Admin holds `bookkeeping_stock_setup` without naming it. The role guide mirror (packages/customization/src/learn-guide.ts `staffRoleGrants`) does the same.

Failing scenario (after integration with OWNER-SEAT-1, which adds engine grants to the catalog): the owner assigns the published Admin role to a bookkeeper. Once `platform.capability_engine_grants` has the `ledger_stock_setup` row (the parity test in staff-owner-seat-boundaries.test.ts forces someone to add it), `staff_selected_grants(...,'"all"',...)` gives that bookkeeper ledger `stock_setup`. Nobody named the permission on any role; the bookkeeper can make the permanent designation. At this tip alone the harm is latent (the catalog carries no engine grants, so Admin gets only the app permission and the ledger refuses), which is why the tests are green.

The record's sentence "A published staff role gets it only by naming it or by 'all' (Admin)" is the gap stated as a feature. "All" is implicit.

Fix expected, part A (you, in this lane):
- Correct the wording everywhere it overclaims: the record's Permission paragraph and finding 3, the comment on `explicitRoleOnly` (capability-operation-executor-factory.ts:87-93) and the comment at composed-application-runtime.ts:1218-1220. Say plainly: the flag only withholds the permission from the local-demo full role; the demo manager and any published role with `applicationPermissions: "all"` still receive the app permission; the published-role rule is owed at integration.
- State what the demo manager is (the owner's stand-in) in the record.
- Fix BLOCKING 2.

Fix expected, part B (the orchestrator, at integration with OWNER-SEAT-1; the lane may not edit 0118 objects or the role catalog):
- Make explicit-only a fact the role catalog can see, not a TypeScript flag on an executor factory. Recommended: carry it as data keyed by capability (the same place the engine grants are mirrored: `CAPABILITY_ENGINE_GRANTS` / `platform.capability_engine_grants` from OWNER-SEAT-1, e.g. an `explicit_only` column), and have the "all" selection for PUBLISHED ROLES skip both the app permission of any operation whose capability is explicit-only and its engine grant unless the role's `applicationPermissions` array names that permission. The owner SEAT keeps it (the ruling names the owner as the holder). Mirror the same rule in `staffRoleGrants` so the role version digest still matches SQL.
- Add the `ledger_stock_setup` row to `platform.capability_engine_grants` and `CAPABILITY_ENGINE_GRANTS` in the same commit, never before the exclusion exists.
- Test through the real published-role path: a published role with `"all"` and a published role listing the bookkeeping permissions without `bookkeeping_stock_setup` are both refused by `platform.ledger_apply_stock_setup` (`ledger.unavailable`); a role that names it is admitted. Add an expected-red control that removes the exclusion and goes red on "an all-permissions role set up stock accounting".

## BLOCKING 2 — the "full role is refused through the gateway" assertion cannot fail for the reason it names

test/postgres/stock-account-setup.test.ts:488-493: `stockSetupCommands(w, BUYER).run(chosen)` prepares the command as BUYER, but `send` (lines 70-78) always invokes as `w.manager`. At that point the manager still holds `stock_setup`. The buyer's own permissions are therefore never exercised at the gateway: whatever refuses this call, it is not the buyer lacking the permission, and `assert.notEqual(buyerRun.text, 'succeeded')` accepts any refusal at all, so it cannot go red for the reason its message names. Fix: make `send` use the same `actor` as `prepare`, and assert the refusal by name (permission refusal at the gateway), not "anything but succeeded". The direct-apply assertion at lines 494-502 is genuine and stays.

## LOW (silent but small; list in the record if not fixed)

- 0184:122-125: the SQL wrapper itself designates a cost-of-sales account for an action that does not use one; only the TypeScript review refuses it. Anything that calls `platform.ledger_apply_stock_setup` without the executor's review (it is granted to `north_star_runtime`) designates it permanently. Cheap fix: in SQL, refuse `cost IS NOT NULL` unless the released operation's block effect is issue/return (the same test `stock_enable_document_books` already makes, 0169 ~21-27).
- 0184:90-106 reads the three accounts without a row lock; `ledger_put_account` (0071:289) takes FOR UPDATE on the account. A re-code that commits between this read and the enrol is not seen. The enrolled account is still the reviewed id, so the choice cannot be steered; only the shown code/name can be stale by one concurrent edit. Add `FOR SHARE OF a` if you want the refusal exact.
- 0184:156-157: the read checks the active pointer and fence but not that the generation is verified, while its comment (0184:141-142) says "on the verified release only". Either check verification or fix the comment.
- 0184:188,193-207: the read still returns the whole released operation catalog and, for every active accrued-liability / inventory / cost-of-sales account, the `unbalanced` and `live` activity flags, to a holder without `journal_read`. Needed by the review; say so in the record.
- 0184:44: only AI employees are refused. A workflow automation principal holding the grant is not ("a person must confirm"); the approval grant's `human_id` still needs a person, so this is defence in depth only.
- stock-setup-review.ts:372-374 with 0184:182-185: codes are unique per company (0071:110) so the match is unambiguous, but a re-coded account with the same name is indistinguishable on the review page to the owner; inherent to choosing by code, record it.
- After a refused confirm (e.g. `stockSetup.accountChanged`) `current.inputs` holds the JSON tokens (surface-composition.ts:3821), so "Edit inputs" shows tokens in the text boxes. Announces itself; restore the typed values.

## Announce-themselves (one line each)

- Migration 0184 collides with OWNER-SEAT-1's 0184; `CLASSIFIED` is re-pinned by both packets.
- OWNER-SEAT-1's parity test (table = mirror = executor factories) goes red on merge until `ledger_stock_setup` is added to `platform.capability_engine_grants` and `CAPABILITY_ENGINE_GRANTS`; adding it is exactly where BLOCKING 1 becomes live.
- `grantStockSetupForTest` is still how every staff journey gets the grant (test/helpers/staff-stock-setup.ts:76); it must be deleted when the owner seat supplies it.
- `ComposedApplicationRuntime.taskInputReview` is typed `ReturnType<typeof stockSetupTaskInputReview>` (composed-application-runtime.ts:263): the Task hook is generic in apps/web, but only one reviewer can be wired. Generic enough for now; a second reviewer needs a composing gateway.
- The task is reachable only through the bookkeeping company workspace; an AI-drafted path is refused by design (person-only). Record that as intended.
- Record gaps already disclosed and still open: no AI request-path test, no Chromium run, `staff-return-refund` / `staff-stock-planning` / `builder-line-billing` not run with the changed helpers.

## Controls (test/evidence/STOCK-ACCOUNT-SETUP-1.expected-red.json)

Genuine (remove the named protection and a harm is stored): `stock-setup-own-permission`, `stock-setup-read-gate`, `stock-setup-recode`, `stock-setup-permanence`, `stock-setup-grant-consumption`, `stock-setup-review-every-account`.

Not a removed protection (they go red on a message while another layer still blocks the harm; keep them but label them as naming controls, not harm controls):
- `stock-setup-account-kind`: `stock_enrol_company` (0170 ~47-49) and `stock_designate_cost_of_sales` (0164 ~25-27) still refuse the wrong kind. The claim text admits this; it proves the refusal is named, nothing more.
- `stock-setup-already-chosen`: with the wrapper check removed, `stock_enrol_company` is skipped anyway (`prior_asset IS NOT NULL`, 0184:117) and nothing is overwritten; the immutable triggers also stand. Red is the missing message only.
- `stock-setup-person-only`: the test builds an AI employee with no live issuance, so `ledger_may` (0157 ~16-27) refuses it either way. The earlier finding was an AI WITH a live issuance acting under a person's grant. Add that case (issuance for the company, the asking person holding `stock_setup`) so the control's red is a stored setup, not a different refusal text.
- `stock-setup-release-key`: genuine, but it mutates 0166 (`inventory_book_history`, the live definition), not this packet; fine as a pin, say so.

Missing: a control for BLOCKING 1 once fixed.
