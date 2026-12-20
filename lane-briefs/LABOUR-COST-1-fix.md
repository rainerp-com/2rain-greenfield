FIX LANE LABOUR-COST-1. Continue branch packet/LABOUR-COST-1 from its current tip (git fetch origin; git switch packet/LABOUR-COST-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/LABOUR-COST-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). Parts 0 and 1 only; part 2 becomes its own packet LABOUR-COST-2 after this is accepted, so reword the Status line to BUILT for parts 0 and 1.
 0. FIRST merge origin/packet/STAFF-APPROVAL-MERGE-1 (newest, accepted) and origin/claude/batch-246b (newest). Use the next free migration, shard and rung on your OWN merged tree only; collisions with other branches are the batch integrator's work, not yours. H1 is written on top of its staff_release_terms and staff_role_holder_losses.
 1. H1: when a release goes live, everyone who holds an 'all permissions' role through a sealed role version loses every permission that the release takes out of 'all' (a by-name mark, and an explicit-only permission), in the same transaction, with the audit row that the listed-selection narrowing writes. Their sessions and pending approvals follow at once. The owner seat keeps it. One PostgreSQL journey with a person who ALREADY holds Admin: can read before, publish and go live, refused after on page, API, search, export, assistant and approvals; a control that removes the narrowing.
 2. Unmarking gives nobody anything at go-live: a person gets it with the next role assignment, and the card says exactly that.
 3. Only a person who holds the permission may AUTHOR the unmark; the refusal says so. The approver needs no such permission but the review names what it opens and to whom. Test the company where only the owner holds it: the owner authors, another approver approves, and the unmark is possible.
 4. H2 and lines: the mark covers the record type, not only its view permission: create, update, archive, its lines, its bookings and its other moves leave 'all' together, and the card lists them. A permission minted later for a marked type is born marked. No operation returns a marked record to someone who may not read it.
 5. H3: confirm it by reading the approvals page and the inbox first. If staged values of a record are shown without the read of that record, close it for every record type, with a test and a control.
 6. rungTable refuses two entries with the same rung in the same family; test.
 7. Fix every sentence in the record and the card that was untrue.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE c310df656

# LABOUR-COST-1 (parts 0 and 1) — independent Critical review (permissions given by name only; stock cost merge)

Reviewer did not write the packet. Read-only in `~/2rain-fix242`: `git fetch`, then `git show` / `git diff` / `git log` / `git grep` at the tip. Nothing was run: no test, control, pnpm or hosted run. Reviewed at `69f02390b`; the tip moved to `c310df656` during the review, which changes only the record (C4 results filled in). Part 2 (labour cost) is not built and was not reviewed.

A helper agent did the wide search for other ways to read a record. Where a finding rests on its reading and I only spot-checked, it says "helper".

One finding blocks (H1). Everything else in parts 0 and 1 holds by reading: the SQL change is exactly the stated one, the mirrors the lane listed are right, the controls are genuine, and no test was weakened.

## Blocking

### H1. Marking a permission does not take it away from anyone who already holds an "all" role, and the review card says it does

- A person's role is stored as a sealed version: the grants are copied into `current_policy_permission_grants` once, when the role is assigned (`db/migrations/0118_staff_company_memberships.sql:171-175`; the seal trigger at `0118:60-65`).
- Every read is authorised from those stored rows through the membership's own role version (`packages/postgres-provider/src/current-policy.ts:304-325` and `667-680`, read: membership, role by `role_id`, grant by permission and resource; no join to the release or the catalog).
- The only thing that narrows holders at go-live is `staff_narrow_role_holders`, and it selects only roles with `manageStaff = false` and a listed (array) selection (`db/migrations/0195_staff_review_without_storage.sql:127-131`). Every "all" role, the shipped Admin included (`packages/domain/src/app/builder.ts:454`, "all"; staff management per the helper), is skipped.
- The other triggers on a verified activation are the owner seat (add-only, `0192:124-147`) and unrelated ones (`0036:383`, `0055:346`, `0117:767`). No migration after 0195 redefines the narrowing; 0204 does not touch it.
- So `staff_selected_grants` (0204) changes only what a *new* assignment of Admin receives.

Scenario: the owner builds "Pay note", assigns Admin to the office manager, later marks "Pay note read" as given by name only. The card says "Access change: the roles with all permissions lose it when this goes live: “Admin”" (`packages/customization/src/render.ts:3327-3328`). The approver signs. The office manager still reads every Pay note, with no end date, until someone reassigns their role. The record's "Test it yourself" says the same untrue thing ("an Admin holder no longer sees Pay notes", record line 49), and claim 5 reads as if it were proven.

The reverse sentence is also untrue for people: "Every role with all permissions holds it again when this goes live" (`render.ts:3334`). An existing Admin holder gains nothing on unmarking (sealed version; nobody gains at activation).

Why the tests did not see it: `test/postgres/permission-by-name.test.ts` calls the resolver function with a definition and a selection. No test assigns a role, activates a marked release and reads as that person.

This gap is already written down for the one-time case: `docs/execution/packets/ENGINE-GRANTS-EXPLICIT-1.md:55` ("Someone assigned an "all" role under the old rule keeps stored grants. Narrowing touches only array roles. Pre-tenant, so no such holder exists. If one ever did, the fix is a narrowing of "all" roles."). That excuse covered a seed migration before any tenant. This packet makes it an ordinary owner action whose whole purpose is to act on people who already hold Admin.

Smallest fix:
1. At verified activation, narrow holders of "all" roles as listed roles are narrowed today: move each holder to the version that keeps only what both their sealed version and the live catalog allow, with the audit row. It can be limited to permissions the new release marks by name if a general "all" narrowing is judged too wide for this packet (owner ruling 1).
2. One PostgreSQL journey: assign Admin, read a Pay note, mark, approve, activate, the same person is refused, the owner and a naming role still read. One control on the new narrowing.
3. Make the unmark sentence true: "People given a full role from now on hold it; people who already hold one are not changed" (or decide to widen; owner ruling 2).
4. If the card gives a number of people, take it at review time as role narrowing already does (STAFF-APPROVAL-MERGE-1 adds `platform.staff_role_holder_losses`, its `0203:223`).

## High (does not change the verdict; fix or state on the card)

### H2. Only the viewing permission can be marked, so a full role keeps create, update and archive, and those return the record

Decision 3 limits the mark to `action === 'read'` (`packages/customization/src/apply/declare-permission-by-name.ts:26-29`). The operation gateway authorises a plain operation by its own permission only; the read-back query's permission is checked only inside the registered-capability branch (`packages/runtime/src/semantic-operation-gateway.ts:2253-2257` opens `if (capabilityAuthorization)`, the read-back check is at 2337-2346 inside it, the plain path executes at 2380). The executor returns the record through the read-back selections (`packages/postgres-provider/src/module-runtime-interpreter.ts:2342-2351`). Spot-checked by me; consumers traced by the helper (`apps/web/src/surface-runtime.ts:4389-4460`, the assistant's session).

Scenario: Pay note read is marked and H1 is fixed. An Admin still holds "Pay note update". They submit an update for a known record and get the whole record back; they can also create and archive Pay notes they cannot list. This behaviour predates the packet, but the packet is what makes "can write, cannot read" an ordinary state, and the card says nothing about it.

Smallest fix: the card names the other permissions on the same record type that full roles keep ("Admin can still add, change and archive Pay notes"). Better, in a follow-up: marking a record type's read marks its write permissions too, or the gateway requires the read-back permission for every operation.

### H3. The approvals page shows staged values without the record's read (helper; not re-read by me)

Helper's reading: the approval worklist checks the decider's permission, not the record type's read (`db/migrations/0120*:33-43`, `move-approval-service.ts:289-409`), and the page prints the record ID and each staged value (`apps/web/src/surface-runtime.ts:7268-7322`). Scenario: a Pay note change needs an approval under a permission Admin holds; Admin opens the approvals page and reads the proposed amount. Predates the packet. Verify, then either require the read there or say so on the card.

## Medium

- **M1. A record type with lines has a second read permission.** A lines table is its own entity with its own `_read` (helper: `packages/customization/src/apply/line-table.ts:171-224`, `record-expansion.ts:214-252`). The mark changes the one chosen permission (`apply/declare-permission-by-name.ts:53-78`). Scenario: "Pay note read" is marked; Admin still queries "Pay note lines". Both are offered in the form, so the owner can mark both, but nothing tells them to. Fix: the card lists the unmarked viewing permissions of the same record type, or the form marks them together.
- **M2. A bookings permission minted before the mark stays unmarked.** `packages/customization/src/booking-slot.ts:1107-1111` builds the "See … bookings" permission as a spread of the read permission: made after the mark it inherits it, made before it does not, and the booking detail shows the owner's title under it (helper: `resource-rows-revision.ts:134-141, 547-564`). Same fix as M1.
- **M3. Nothing requires the person who unmarks to hold the permission.** A role draft has an author-must-hold check in the signed terms (`0195:76-91`); `declarePermissionByName` has none, and `staff_release_terms` was not changed. The gate is the approval alone. The card does begin "Access change:" and names the roles, which is plain. What limits it today, read in 0118: nobody assigns a role to themself (`0118:69`, `p=ids[1]`), and a grantor who is not the owner must already hold every grant of the role they assign (the ceiling, `0118:109-122`, checked at `0118:146`). So a person without the read who gets an unmark approved cannot receive the new Admin version from themself, and cannot hand it out; only the owner or someone who already holds the read can. Unmarking gives existing holders nothing (sealed versions). Whether a Customize author can also approve their own unmark was not traced (see Not checked). Recommended: owner ruling 3.
- **M4. Rung 139 is taken twice and nothing in the table refuses a duplicate.** `PERMISSION_BY_NAME_OPERATION_READER = 139` (`packages/canonical-model/src/permission-by-name.ts:20`) and HOLD-EDIT-1's `LINE_STOCK_HOLD_HISTORY_OPERATION_READER = 139`. `rungTable` only freezes (`reader-rungs.ts:264-268`). If both land on 139 a runtime that reads one and not the other passes the floor for both. Whoever merges second takes 140; check whether an architecture test pins uniqueness.

## Low

- `alwaysByName` reads an `authored.labourCost.permissions` key that nothing writes (`apply/declare-permission-by-name.ts:17-22`), and the refusal rule and drafter guidance mention "reading cost rates" (`change-kinds/declare-permission-by-name.ts:36`). Dead until part 2; harmless.
- `schemas.ts:3008-3012` accepts the mark on any permission; only Customize limits it to owner-built viewing permissions. A hand-authored base could mark a first-party permission. SQL and mirrors would honour it consistently.
- The owner seat is add-only and a revoked seat row stays revoked (`0192:118-141`). With no seated owner and no naming role, a marked type is readable by nobody; any Customize author plus an approver can unmark it, so it is recoverable.
- The policy projection omits the mark (helper: `packages/compiler/src/projections.ts:2877-2882`). Correct today because role resolution reads the app definition; note it for anything that later resolves roles from the projection.

## What was traced and holds

**Part 0.**
- C1: `0203_record_parts_put_back.sql` is byte-identical to COST-OBJECT-SOURCES-2's 0201 (`git diff` empty) and is the last definition of `ledger_record_pl` (after `0202:98`). `stock_books_write` is last defined at `0202:23`. Manifests point the panel controls at 0203 and the books-write controls at 0202; no entry names 0200's or 0201's superseded bodies.
- C2: the edit is accepted only with `take.when === 'button'`, no `inStates`, no `hold`, no `beforeApproval`, no `returnPanel`, empty `settledOn` and `putBackOn` (`packages/customization/src/apply/line-stock.ts:597-605`); anything else falls to the existing refusal. Stricter than the review asked on `returnPanel` (must be absent, not equal), which is safe. The drafter refuses `hold`, `takeIn`, `beforeApproval` (`line-stock-draft.ts:439-450`). Control `lc0-link-edit-refuses-hold` is genuine.
- C3: shard 153 wired in `ci.yml:858, 1332-1334`, `run-matrix.sh:354`, `package.json:204`, lock observability.
- C4: recorded at `c310df656`, all 15 red (lane run).
- M1: `reason: 'costRecordUnavailable'` (`inventory-posting-service.ts:11207`) maps to `OPERATION_COST_RECORD_UNAVAILABLE` (`apps/web/src/gateway-error-codes.ts:205-207`, catalog `message-catalog.ts:427`), one contract test (`surface-runtime-contract.test.ts:927-931`).
- The merge (`38111e298`): 26 files touched on both sides. Read for `customize-screen.ts`, `apply/line-stock.ts`, `line-stock-draft.ts`: the batch's hold, take-step and approval forms and the packet's link edit are both present. Other files not read line by line.

**Migration 0204.**
- `staff_selected_grants` differs from its latest body (`0197:244-290`) by exactly two lines: `UNION SELECT north_star_internal.permission_by_name_only(definition)` (script diff). No definition between 0197 and 0204.
- `search_path = pg_catalog, pg_temp` on both; the new function is revoked from PUBLIC, the same as `booking_explicit_permissions` (`0197:232-236`), which is called from the same place; `CREATE OR REPLACE` keeps the 0192 revoke.
- No NULL can enter the `NOT IN` set (`permissionId IS NOT NULL`), so "all" cannot collapse to nothing.
- Cost: one more pass over `definition->'permissions'` per call, next to two passes over operations; nothing measurable.
- Older releases: no mark, empty set, identical output. A named selection is admitted before the explicit set is consulted, so the owner seat (`0192:132-135`) and a naming role hold it.

**Mirrors.** `explicitOnlyPermissions` (`capability-engine-grants.ts:117-123`), the role guide through it (`learn-guide.ts:223-228`; capabilities derive from those grants, 340-348), the local demo full role (`composed-application-runtime.ts:1290-1307`), line-totals (`line-totals.ts:2902-2914`). Helper found per-permission live checks, with the reader's stored grants, for: semantic queries, reports and exports, linked labels, figures, rollups, filters and map groups, time entries, work log, booking usage, availability, diary, attachments, generated documents, communications, ledger sources; AI employees act with the intersection of their role and the asking person's live grants (`0156:359-388`, `0157:8-30`); workflows need the automation principal's and the approver's grants. The role composer offers only what the author holds and cannot edit an "all" role. No "copy Admin" path, no role-is-admin shortcut in `apps/web`. `render.ts:2397` ("roles with all permissions" for billing actions) concerns operations, not reads. All of these inherit H1: an existing Admin still "holds" the read everywhere.

**Compile, upgrade, rung.** The mark survives normalization and replays as its own member (`upgrade-replay.ts:811-818`); drafts are replayed members, so a merge of two drafts cannot drop it. The floor is pushed in `postingOperationReaderFloors` (`document-posting-engines.ts:285-288`), which returns the maximum of everything declared (`document-posting-engines.ts:308`), so a release with a stock cost link (138) and a mark gets 139; its call site is unconditional (`packages/compiler/src/projections.ts:593-597`).

**Controls.** Nine new controls: each mutation removes the thing its claim names and the declared message is the assertion that would fail (by reading). The three re-pointed controls keep their mutation text and each `original` occurs once in 0204. Removed test lines between the merge and the tip: one counter (`CLASSIFIED`) and three file names; nothing weakened there. Across the merge itself (each parent to `38111e298`) the removed test lines are counters, shard headers, re-pointed manifest entries and COST-OBJECT-SOURCES-2's already reviewed test changes (listed by grep, not compared line by line with `f20ab1875`). The gap is coverage, not falseness: no control exercises a live holder (H1).

## Merge hazards

| Thing | Taken by |
|---|---|
| Migration 0203 | this (`record_parts_put_back`), HOLD-WRITERS-1 `92f918adc` (`customer_decision_stock_moves`), STAFF-APPROVAL-MERGE-1 `8f68328b6` (`staff_review_requests`) |
| Migration 0204 | this (`permission_by_name_only`), STAFF-APPROVAL-MERGE-1 (`staff_approver_raise`) |
| Shard 153 | this (300 s), HOLD-WRITERS-1 (1000 s), STAFF-APPROVAL-MERGE-1 (600 s), HOLD-EDIT-1 `573508675` (379 s) |
| Rung 139 | this, HOLD-EDIT-1 (M4) |

- Whatever number this packet's first migration ends on, it must stay after 0202 (C1), and every manifest naming 0203 or 0204 must be re-pointed (six manifests name 0203; LABOUR-COST-1, X42-S2, STOCK-ACCOUNT-SETUP-1 and RESOURCE-ALLOCATION-1 name 0204). Regenerate the snapshot.
- `staff_selected_grants`: neither HOLD-WRITERS-1 nor STAFF-APPROVAL-MERGE-1 redefines it, the catalog, the owner seat or the narrowing trigger. No semantic clash today.
- STAFF-APPROVAL-MERGE-1 replaces `staff_release_terms` (its `0203:587`) and `staff_read_decision_receipt`, and adds `staff_role_holder_losses`. The H1 fix (narrowing, loss count) and any M3 author check must be written on top of those bodies, so land STAFF-APPROVAL-MERGE-1 first.
- None of the colliding 0203/0204 files redefines `ledger_record_pl` or `stock_books_write` (function lists read), so C1 survives any ordering after 0202.
- BATCH-247A: no such branch on origin at fetch time. Unchecked.

## Not checked

- Nothing was executed; counts are the lane's.
- Whether a Customize author may approve their own unmark; who is given `customize_author` besides the owner seat; whether the by-name line appears in the signed terms of a change set or an upgrade (the card text is produced by `staffRoleLines`, not traced to the signed bytes).
- A role draft or preparation that is pending when a mark goes live.
- H3 and the helper's SAFE list were not re-read line by line. Helper left unclear: fuzzy and AI search internals, the discussion inbox, schedule inbox, customer statements, contact activity, scheduled workflow triggers, header totals over a marked child, how automation principals get memberships.
- Retiring a marked permission and adding the same ID again.
- Activation refused below rung 139 on a real older runtime; the browser run of the form and card.
- The 23 merge files not named above.

## Owner rulings

1. **Should marking take the permission from people who already hold a full role, at go-live?** Recommended: yes, with an audit row per person, as listed roles are narrowed today. Otherwise the feature does nothing for the people it is aimed at. Sub-question: narrow full-role holders for every removal (also closes the ENGINE-GRANTS-EXPLICIT-1 note), or only for by-name marks. Recommended: every removal.
2. **Unmarking.** Recommended: nobody gains at go-live (the existing rule); the card says people given a full role from now on hold it.
3. **Who may unmark.** Recommended: only someone who holds the permission may author the unmark (same rule as naming it into a role), checked in the signed terms.
4. **Is marking only "view" enough (H2, M1, M2)?** Recommended: marking a record type's view also marks its add, change and archive permissions and its lines and bookings views, as one choice the card lists.
