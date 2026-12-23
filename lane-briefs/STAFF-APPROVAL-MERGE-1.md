You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/STAFF-APPROVAL-MERGE-1 from origin/claude/batch-246b, then merge origin/packet/OWNER-SEAT-3 (78feef458 or its newer tip if it only fills in results), then origin/packet/STAFF-DRAFTS-1 (26a98b43e). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: STAFF-APPROVAL-MERGE-1. TOPIC: OWNER-SEAT-3 (accepted with conditions) and STAFF-DRAFTS-1 (REVISE) rewrite the same approval code. Put them together by hand, fix both reviews, and produce the evidence both still owe. Critical: approvals, permissions, migrations. Both reviews are at the end of this file. Push after each step.
ORCHESTRATOR RULINGS (final):
 STEP 1, the merge. Renumber both migrations above the batch's last one (none of these files is on main, so edit them in place; nothing already on main may be edited). Re-point every control that names them, regenerate the snapshot, take the next free shards within 480 s, re-measure staff-second-approver. Merge by hand, never by picking a side: #approveOrStage, runStaffWorkerPass, openStaffPublisher and its seams, the staff-main worker object, the staffFieldPreview list, the fixture, and every terms function. Show in the record, per function, that each side's behaviour survives.
 STEP 2, STAFF-DRAFTS-1 blockers. B1: the claim fix the review gives, with a test that really kills the worker process mid-preparation, and a control. B2: without a worker flag the worker always verifies the candidate itself and compares the digests with the stored evidence; an admission forged during staging is never trusted, and the worker's own admission after a cut is accepted. Test both, with controls.
 STEP 3, I1: upgrade staging gets its own inserter that only the verifier login may call, with the same re-checks in SQL as the staff one where they apply. The grant revoked from runtime is NOT restored. Prove that a platform upgrade is staged, approved and live in pilot mode with the runtime login unable to insert a preparation.
 STEP 4, the author is told. Build the status line now rather than switching drafting off: the author sees sent, being prepared, ready for a reviewer, refused and why, or lapsed, on the three drafting screens; a lapsed or refused request can be sent again on the same base without redrafting.
 STEP 5, OWNER-SEAT-3 M1 to M3. M1: a refusal that prepared nothing is tried again by itself on the next passes with a growing wait (at most 30 minutes); one that prepared storage, after 30 minutes. M2: older or newer is judged by the platform package version, and a refused downgrade is shown on Customize. M3: orphan generations are retired by the function STAFF-DRAFTS-1 brings; a recurring database error cannot prepare a new one each pass.
 STEP 6, the P3s of STAFF-DRAFTS-1: the withdraw/approve write skew, the unguarded orphan sweep, attempts spent by waiting, the missing error handler on the LISTEN client, a control on the inserter's own author check. Add the FORCE RLS probe: the same journey with the definer functions owned by a non-superuser installer. If it fails, fix it and say so.
 STEP 7, evidence: everything listed as unproven in OWNER-SEAT-3's review R1, all of its 13 controls and 4 re-pointed ones, all STAFF-DRAFTS-1 controls (7 new, 18 re-pointed), and the suites of both packets, on the merged tree. Refresh both record-claims and replace RESULTS_ROUND2. The records of the two packets stay the place for their claims; your own record covers the merge and the fixes.
STAYS OUT: PUBLISH-SET-2 (approval bound to the member list), vertical B of staff drafts, one owner removing another owner's approver standing.
Parallel lanes: LABOUR-COST-1 redefines staff_selected_grants; HOLD-WRITERS-1, CANCEL-EFFECTS-1, HOLD-EDIT-1 touch line stock and bookings. Stay clear of those.

===== REVIEW OF STAFF-DRAFTS-1 =====
VERDICT: REVISE 26a98b43e

# STAFF-DRAFTS-1 — independent Critical review

Subject: `origin/packet/STAFF-DRAFTS-1` at `26a98b43e`, `git diff 9afe94553..26a98b43e`.
Method: read-only (`git show` / `git diff` / `git log` in `~/2rain-fix242`). Nothing was run.
Line numbers: `0200` = `db/migrations/0200_staff_review_requests.sql`; `cs` =
`packages/postgres-provider/src/customization-service.ts`; both at `26a98b43e`.

## Summary

R1 to R5's authority rules hold. I found no way for the ERP's runtime login to insert or alter a
review preparation, receipt or request; no route to self-approval; and no route by which a reviewer
reads text that differs from what goes live. The 7 new controls are genuine, and the 13 + 5
re-pointed controls keep their claims (one stale claim sentence, one that reds on a refusal code).

Two things block, both small:
- **B1.** Recovery after a real process kill does not work as claim 4 says. It fails closed. The fix
  is one predicate in a migration that becomes immutable once it lands.
- **B2.** R6 is not closed. The worker refuses a runtime-admitted candidate only if the admission
  exists before its pass; one that lands during the pass is trusted. The same code makes the
  worker's own admission unusable after a cut. One fix covers both.

Separately, the integrator has one hard item (I1): OWNER-SEAT-2/3 stage upgrade reviews by inserting
preparations on the runtime login, which this packet revokes in pilot.

## Blocking

### B1 — a worker killed mid-preparation is not recovered; the request is refused by its own orphan

Claim 4 and design R5 say "the generation id is recorded before staging; the next pass expires an
orphan". That is true only when the pass fails with an exception. It is false when the process dies
(OOM, power-off, crash).

Scenario (storage change, e.g. an added field):
1. The worker claims the request (`PREPARING`), records generation G1 (`cs:3604-3608`), stages
   storage, and is killed before it marks the request.
2. The row stays `PREPARING` with G1 unreleased. The orphan sweep ignores it: it lists only
   `REQUESTED/REFUSED/EXPIRED/WITHDRAWN` (`0200:277`).
3. Five minutes later `staff_claim_review_requests` returns the dead claim to `REQUESTED`
   (`0200:223-227`) and claims it again in the same call (`0200:228-238`). The sweep ran before the
   claim (`cs:3362-3374`), so G1 is still live.
4. The second attempt then meets its own orphan:
   - G1 reached `PREPARED`: the `competing` check (`cs:3570-3578`) returns `ANOTHER_REVIEW_PENDING`
     and the request is `REFUSED` with a wrong reason.
   - G1 is still `PREPARING`: `staff_record_review_generation` returns false (`0200:258`), the
     worker returns `UNCLAIMED` without marking (`cs:3608`, `cs:3400-3405`), and the row sits
     `PREPARING` for another 5 minutes, repeating until it expires at 15 minutes.
5. Either way the request dies, and in vertical A the author is not told (see N1). Until G1 is
   retired, other authors' storage requests are refused `ANOTHER_REVIEW_PENDING`.

Why the tests miss it: both cut tests fail by exception, which marks `RETRY` and puts the row back to
`REQUESTED` before the next sweep (`staff-review-requests.test.ts` step 10 via
`afterReviewStorageStaged`; `staff-field-preview.test.ts` "a cut after staging…" via an insert
trigger). No test leaves a row `PREPARING` and lets the claim lapse.

Smallest fix (one of):
- In the claim's pick (`0200:231-233`) add `AND (q.generation_id IS NULL OR q.generation_released)`.
  A returned dead claim then waits one pass, the sweep retires G1, and the pass after claims it.
- Or have the sweep also list `PREPARING` rows whose claim is older than 5 minutes.

Add one test: set `claimed_at` back 6 minutes on a `PREPARING` row that has a staged generation, run
two passes, expect `PREPARED` and G1 `EXPIRED`. Add one control on the new predicate.

### B2 — R6 is a pre-check only: an admission the runtime login lands during the pass is trusted, and the worker's own admission is refused after a cut

Claim 3 says the worker "admits the candidate itself; one the runtime login admitted first is
refused". The code does less.

What the code does:
- The only gate is a read before staging: no flag and an admitted release → `NOT_REPRODUCIBLE`
  (`cs:3559-3568`).
- Later, `ensureReleaseAdmitted` (`cs:3625`) returns at once if an admission exists
  (`composed-application-runtime.ts:2113`), without verifying anything.
- The worker then sets `candidate_admitted` whoever admitted (`cs:3635-3638`), and the inserter asks
  only for that flag (`0200:341-342`).
- The preparation's evidence digest is read from the stored evidence row
  (`insertReleasePreparation`, `SELECT evidence_version, result_set_digest FROM
  platform.release_verification_evidence`), which the runtime login can insert (`0013:250-254`).

Scenario A (security, needs a compromised ERP — the threat R1 and R6 exist for):
1. The ERP requests a review of a storage change it drafted in a real session.
2. It polls `module_storage_generations`, which runtime may read (`0007:76-83`, `:772`). A row for
   its candidate appears once the worker stages storage, which is after the pre-check. (I did not
   confirm whether the row is visible at the start or the end of staging; either is before
   `cs:3625`, and blind timing also works.)
3. It inserts forged verification evidence and an admission for the candidate, exactly as step 9 of
   the test does, but now.
4. The worker's `ensureReleaseAdmitted` finds the admission and skips semantic verification. The
   flag is set and the review is inserted with the forged evidence digest.
5. A reviewer approves the true diff. Activation does not re-run verification (the record's own
   "Traced" note), so a candidate that was never verified goes live.

A change with no storage has a shorter window (pre-check to `cs:3625`), but the ERP can retry with
new drafts.

The control `worker-trusts-runtime-admission` and test step 9 cover only an admission that exists
before the pass.

Scenario B (recovery, no attacker): the worker admits, then does not record the flag.
- The process is killed between `cs:3625` and `cs:3635`, or the verifier call throws and the request
  is marked `RETRY`.
- Or the author withdraws during preparation (token cleared, `0200:184`; flag call returns false,
  `cs:3639`) and sends it again. Withdraw has no screen in vertical A, so this path is latent.
- The next attempt sees an admitted release with no flag and refuses `NOT_REPRODUCIBLE`, terminal.
- It is permanent: an identical re-draft returns the same patch and candidate (`cs:2716-2753`), so
  every new request meets the same admission until the live release moves.

One fix covers both: when no worker flag exists for the candidate, the worker runs the semantic
verification itself in that pass, whether or not an admission row exists, and compares its result
digest with the stored evidence. Equal: record the flag and continue. Different or failing:
`NOT_REPRODUCIBLE`. Who inserted the row then no longer matters.

Do not fix B alone by "record intent first, then trust any admission": that widens A.

Add a test and a control for A: forge the admission from the `afterReviewStorageStaged` seam and
expect `NOT_REPRODUCIBLE`.

## Integration (item 7) — what the integrator must watch

### I1 — OWNER-SEAT-2/3 upgrade staging inserts preparations on the runtime login; this packet revokes that in pilot

- `origin/claude/batch-246b` adds `prepareUpgradeReview` → `#approveOrStage(…, stage=true)`, which
  calls `prepareReleaseWithoutStorageTransition(this.connection.runtimePool, …)` and
  `insertModuleReleasePreparation` inside `withTrustedRequestTransaction(this.connection.runtimePool, …)`.
- `origin/packet/OWNER-SEAT-3` wires it into the pilot worker: `stageDraftedUpgrades` in
  `staff-publisher.ts`, called from `runStaffWorkerPass`.
- `0200:430` revokes `INSERT` on `release_activation_preparations` and
  `transition_preparation_receipts` from `north_star_runtime` in pilot.

After the merge every upgrade staging in pilot fails with `permission denied`. CI will show it red.

The fix must not be to restore the grant: that reopens R1 (the ERP shares the runtime login). Upgrade
staging needs its own verifier-only definer inserter, or `staff_insert_review_preparation`
generalised with upgrade-specific checks: the upgrade row exists, the candidate is the upgrade's, the
base is live, and `staff_review_patch_id` is NULL only for an upgrade. This needs a ruling on which
packet carries it (see Owner rulings).

### I2 — renumbering

- `0200` collides with batch `0200_staff_second_approver`; batch also has `0201` and `0202`, and
  OWNER-SEAT-3 has `0201_staff_approver_raise`. This migration becomes `0203` or later.
- 14 control entries pin the path `db/migrations/0200_staff_review_requests.sql`: 4 in
  `BUILDER-REVIEW-1`, 4 in `ROLE-PUBLISH-SIGNED-1`, 5 in `STAFF-DRAFTS-1`, plus the record text. All
  must move with the file.
- `CLASSIFIED = 1368` (`expected-red-live-target.test.ts:814`) must be re-derived with
  `regen-shared`, not merged by hand.
- Shard `postgres-140` collides with PUBLISH-SET-1's 140-142; batch goes to 152.
- `db/schema.snapshot.json` must be regenerated on CI (the record already says the committed one
  keeps a hand-ordered overload pair).

### I3 — the two `CREATE OR REPLACE` bodies are copies; later numbers win

- `staff_configure_store_writers` (`0200:419-456`) is 0058's body plus the one `REVOKE`. I diffed it.
- `staff_release_terms` (`0200:461-548`) is 0195's body plus the `WITHDRAWN` predicate. I diffed it.
- Neither batch `0200-0202` nor OWNER-SEAT-3 `0201` redefines either function, so order is safe
  today. Any later packet that replaces `staff_release_terms` must carry the `WITHDRAWN` predicate
  (`0200:544-546`) or withdrawn reviews return to Decisions. The control `withdrawn-review-offered`
  guards this only if its path follows the newest definition.
- Checked in the sibling migrations (batch `0200`, OWNER-SEAT-3 `0201`): neither touches
  `staff_release_target`, `staff_release_terms`, `staff_release_choices`, `staff_review_claim` or the
  `customize` row of `staff_decision_kinds`. Their `staff_reviewer_target` is the terms reader for
  the new `reviewer` / `approver` kinds (targets are people), not for `customize`.
- So a `customize` decision still goes through 0092's `staff_release_target` and its "separate
  approver" refusal, and no terms body exists that lacks the `WITHDRAWN` predicate.
- Not read in full: OWNER-SEAT-3's new `staff_apply_decision` body (it replaces 0118's).

### I4 — text conflicts with semantics

- `customization-service.ts`: batch and OWNER-SEAT-3 both edit the region around base lines
  3264-3400, next to the deleted `prepareStaffReview`. Batch adds a `.catch` on `admit()` that maps
  `LogicBlockReleaseRefusal` to `CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED`, and a `logicBlockUseIssues`
  re-check at approval. The worker's `#prepareRequest` calls `ensureReleaseAdmitted` directly
  (`cs:3625`) and has neither.
  - Effect after merge: a staff-requested change whose calculation fails its examples ends as
    `RETRY` ×3 → `REFUSED(INTERNAL)` instead of a named refusal.
  - Today's reviewable kinds (`addField`, refund / linked-document `changeSet`, `saveStaffRole`) do
    not add calculations, so this is not live yet. It must be ported before vertical B widens kinds.
- `runStaffWorkerPass` return shape: this packet adds `reviews`, OWNER-SEAT-3 adds `staged`. Keep
  both, with requested reviews last (R5).
- `staff-publisher.ts` seams list and `StaffPublisher` interface: both packets add members.
- `staff-main.ts`: this packet sets verifier pool `max: 3` and adds the LISTEN client; OWNER-SEAT-3
  adds `staging: new Map()` and stderr lines in the same block.
- PUBLISH-SET-1 raises the change-set cap from 16 to 100. Staff review still admits only the refund
  and linked-document shapes (`cs:3523-3532`), so nothing widens. Its `memberWhere` edits to the
  draft pre-checks touch `#draft`, which this packet split into `#admitChange` (`cs:2895`): a
  semantic port, not a text merge.
- `reviewer_available` (`0200:165-173`) uses approver-eligibility events, not OWNER-SEAT-2's
  `staff_reviewer_authority`. It is unused on screens in vertical A; align it before B shows it.

## Non-blocking findings

### N1 (P2, product) — in vertical A the author is never told a request was refused

The screen says "Sent for review" (`message-catalog.ts:251-258`). Every worker refusal is
asynchronous, and per-request status on the three screens is left to vertical B (record, "Left").
`staffReviewRequestStatus` exists but nothing composed in `pilot-composition-root.ts` calls it.

The common case: only one storage review can be pending per environment (`0200:366-370`,
`cs:3577`). While one field change awaits a decision (up to 23 h), every other author's storage
change is `REFUSED(ANOTHER_REVIEW_PENDING)`. They see "Sent for review" and nothing ever reaches
Decisions. There is also no withdraw on any screen and no "reject" outcome
(`staff_consume_release` accepts only approve). See Owner rulings.

### N2 (P3) — withdraw and approve can both commit

- `staff_withdraw_review_request` checks "no approval" in its snapshot (`0200:184-186`, via `:69-70`).
- The approval insert checks "terms not null" in its own snapshot (0163 `staff_review_claim`).
- Neither locks a row the other reads, so both can commit.

Result: status reads `WITHDRAWN` while the change goes live, or the worker expires the generation
and the approved change never activates. Latent until withdraw has a screen.
Fix: both sides lock the same row, e.g. the request row `FOR UPDATE` inside `staff_review_claim`
when one names the preparation.

### N3 (P3) — the orphan sweep is unguarded and trusts a no-op

- `cs:3362-3374` is outside the per-request try/catch. One orphan whose retire throws ends the
  request step every pass, before any claim or expiry.
- `#retireGeneration` updates only `state='PREPARED'` (`cs:3450-3451`). If it matches no row (the
  generation is still `PREPARING` after a kill, or a concurrent pass is mid-staging),
  `staff_review_generation_released` still marks it released (`0200:280-285`).
- `staff activations` (one-shot) also runs `runStaffWorkerPass`, including this step, and can run
  beside `staff worker`.

Fix: wrap each orphan in try/catch; mark released only when the generation is absent or terminal.

### N4 (P3) — waiting conditions spend the three attempts

`staffReviewRefusalFor` returns null for an unverified pointer or a lock timeout (`cs:955-956`), so
they mark `RETRY`, and each claim increments `attempts`. With NOTIFY-driven passes 3 s apart, a
request sent while an activation is stuck is `REFUSED(INTERNAL)` within seconds.
Fix: do not count these as attempts, or return the claim without the increment.

### N5 (P3) — NOTIFY path

- The LISTEN client (`staff-main.ts:235-241`) has no `'error'` handler and no re-LISTEN. A dropped
  connection either throws an unhandled `'error'` (the process exits; the verifier pool has no
  handler either, so this class already existed) or silently leaves the poll only.
- A hint that arrives during a pass is dropped (`hinted` is a no-op then), so the request waits a
  full interval.
- Authority is unchanged: fixed channel, empty payload, at most one early pass per 3 s, poll kept.

### N6 (P3) — control wording

- `supplier-confirm-other-author` (`BUILDER-SUPPLIER-CONFIRM-1`) still claims "A confirmed
  AI-channel patch is admitted only for its own author", but now mutates the draft-time reuse check
  (`cs:2739`), the same line as the new `drafted-by-another`. The admission claim is enforced by
  `0200:118` and `0200:323`. The control is genuine; the claim sentence is stale. Reword it.
- `BUILDER-AI-REVIEW-1`: two entries now share one mutation (`cs:3226`). Not false, redundant.
- `builder-review-author` now mutates `0200:118`. Under the mutant the second author's request is
  still refused, by the inserter (`0200:323` → `STALE`), which the fixture maps to
  `CUSTOMIZE_DRAFT_STALE`. The test expects `CUSTOMIZE_CHANGE_NOT_FOUND`
  (`staff-field-preview.test.ts:521-528`), so the red is a refusal-code mismatch, not "another author
  submitted". The record says so ("a second layer now fires first"). The control detects the removed
  line; it does not show harm.
- The inserter's own author check (`0200:323`) has no control. Removing it survives every test,
  because the request layer refuses first. Add one: write a request row for another principal as the
  owner role and expect the pass to refuse.

### N7 (P2, product) — a review that lapses or is withdrawn cannot be sent again on that base

A prepared review that nobody decides within 23 h, or that its author withdraws, leaves its
preparation behind. A new request then raises `STAFF_REVIEW_ALREADY_SUBMITTED` (`0200:134-136`), and
an identical re-draft returns the same patch and candidate.

The sole-owner case hits this directly: the screen tells the author to wait until the owner names a
reviewer; if that takes more than 23 h the change can never be re-sent until the live release moves
or the bytes change. Rule with N1.

### N8 (P3, as before) — a second patch on the same candidate blocks the first author

A different spelling that compiles to the same candidate makes the request `STAFF_REVIEW_UNAVAILABLE`
(`0200:119-121`) or `STALE` at insert (`0200:324-325`). Any Customize author can do this to another.
It fails closed and matches the pre-existing alias behaviour (`builder-review-direct-alias`).

## Answers to the seven checks

### 1. R1-R6

**R1 holds.**
- Runtime has only `SELECT, INSERT` on the two tables (`0004:1110-1111`); `0200:430` removes
  `INSERT` in pilot. Update and delete are rejected by rules for every role (`0004:783-801`).
- No other SQL function inserts into either table (grep over `db/migrations`). The only inserter is
  `staff_insert_review_preparation`, EXECUTE to the verifier only (`0200:403`, `:408-414`).
- `staff_review_patch_id` is set by the function (`0200:376-377`), never by the caller.
- No login has any grant on the request table (`0200:60-62`; test asserts it).
- Every definer function has `search_path=pg_catalog,pg_temp`, `REVOKE ALL … FROM PUBLIC`, and one
  explicit grant. The helpers in `north_star_internal` are not definer and not granted.
- Demo mode keeps the runtime INSERT (`0200:422`); demo is not production.
- Other in-process callers of the insert helpers (approve, upgrade, boot) also insert
  `release_approvals` on runtime, already revoked in pilot by 0055, so the revoke breaks nothing at
  this tip. It does break OWNER-SEAT-2/3 (I1).

**Session binding holds.** `staff_review_session` (`0200:91-101`) derives the person with
`staff_session_principal`, compares `t,e` to the ambient settings, and reads the session row by
handle and principal. The request row's principal and family come from it (`0200:144-146`).

**R2 holds for an honest worker.** `cs:3488-3536`: allow-listed kind and channel, stored kind equals
parsed kind, re-record and re-pin unchanged, digest equal, replay matchers for change sets,
`#admitChange` for the rest. `#reproduce` (`cs:4453`) rebuilds the candidate from stored patches and
compares roots. Stated residual: the screen confirmation for AI-channel patches is checked only in
the ERP (`cs:3224-3263`).

**R3 holds.** See check 2.

**R4 holds.** Status reads only the caller's own rows (`0200:175`); refusal codes are a CHECK
(`0200:47-50`); the NOTIFY payload is empty (`0200:149`, `:188`).

**R5 holds only for exception cuts.** See B1, B2 (scenario B), N3, N4.

**R6 does not hold in full.** See B2: the gate is a pre-check, and the SQL flag is set whoever
admitted. `worker-trusts-runtime-admission` mutates the right line for the case it covers.

Tenant binding of the verifier functions: they take `t,e` as arguments and do not compare them to
ambient settings. This matches the existing verifier functions (`staff_pending_decisions`), and the
inserter sets the settings itself (`0200:305-306`). Acceptable for a one-realm verifier login.

### 2. What the worker re-checks, and races

Inside `staff_insert_review_preparation`, in one transaction (`0200:301-386`):
- request row `FOR UPDATE`, status and claim token (`:301-303`);
- policy epoch lock (`:307`);
- request age 15 min (`:308-311`) — this is request age, not claim age as the header says;
- account active `FOR SHARE` (`:312-314`);
- session family not revoked (`:315-316`);
- author grant now, same predicate as 0040 plus "not an AI employee" (`:317`, `:78-88`);
- patch is the author's, alone on its candidate, no upgrade on it (`:323-327`);
- live pointer `FOR SHARE` equals the request's base, parent revision equals live (`:320`, `:328-331`);
- candidate not already prepared (`:332-333`);
- rows name exactly this base, candidate, receipt, generation; generation `PREPARED` and unexpired
  (`:335-348`);
- role delegation (`:351-364`); one staged review at a time (`:366-370`).

Races:
- **Withdraw during preparation:** the inserter holds the row lock; a concurrent withdraw waits, then
  re-evaluates and withdraws the now-prepared review; terms exclude it. A withdraw that lands first
  clears the token and the inserter returns `UNCLAIMED`. Storage is retired next pass. Correct,
  except B2 scenario B.
- **A publish in between:** the worker holds the release-scope lock for the whole preparation
  (`cs:3486`), and activation takes the same lock; the inserter also re-reads the pointer. Correct.
- **Two workers:** claim uses `FOR UPDATE SKIP LOCKED` and a fresh token per claim; the scope lock
  serialises preparation. Correct, except N3's sweep.
- **A claim that expires mid-work:** the old token is gone, so the slow pass gets `UNCLAIMED`.
  Correct. The new claimant then hits B1.
- **A retry after a cut:** correct for exception cuts; wrong for a killed process (B1, B2).

### 3. Self-approval and reviewer text

**No route to self-approval found.**
- The patch author comes from the session (`0055:363-379`, unchanged).
- The request requires `authored_by` = session principal (`0200:118`); the inserter re-checks against
  the request's principal (`0200:323`).
- 0092 `staff_release_target` refuses the maker or any patch author.
- Terms require exactly one patch, the one named on the preparation (`0200:510-512`).
- A second author who saves the same bytes is refused at draft (`cs:2736-2746`) and so cannot become
  a non-author of their own idea.
- The release maker is the service identity (`cs:2761-2768`), so the rule rests on the patch author,
  as before. The test asserts the author is refused on a worker-inserted preparation.

**No route to differing text found.**
- `reviewed_diff` is built by the worker from the reproduced parent and candidate (`cs:3592`).
- Terms require the preparation's root and evidence digests to equal the registered release
  (`0200:494-497`), and show the stored patch payload beside the diff.
- Approval re-renders (unchanged).
- Runtime can no longer plant a preparation with its own text; the forgery test proves it.

Trust boundary: the SQL inserter does not validate `reviewed_diff` content. The worker and the
verifier login are trusted for that, as they already were for approval.

### 4. Recovery

- **Orphan storage:** B1, N3.
- **The 23 h block:** real and broader than the record says. An orphan no request owns blocks storage
  reviews until it expires. So does any undecided prepared review (N1). After a kill mid-`prepare`,
  a generation left `PREPARING` is marked released without being expired (N3).
- **One bad request starving others:** bounded. Oldest first, 2 per pass, 3 attempts, own try/catch
  (`cs:3388-3441`). Exceptions: N3 (sweep outside the try) and N4 (attempts burned by waiting).
- **NOTIFY:** N5.

### 5. Deleted in-process submit, controls, tests

- **Callers:** no production reference to `prepareStaffReview` remains; one stale comment at
  `test/postgres/staff-guided-refund-review.test.ts:47`. The three screens take `StaffReviewSubmit`.
  The fixture's `review.prepare` is request + worker step, mapping refusal codes back.
- **Re-pointed (13):** each mutation removes the first check that now carries the claim; where a
  second layer also refuses, the red is on the refusal code (N6). Three claims were
  reworded to the new recovery behaviour (`builder-pending-interrupted`,
  `builder-review-interruption`, `storage-change-prepared-without-storage`), honestly. One stale
  sentence (N6).
- **Moved (5):** same text, path `0195` → `0200`; the 0200 body is 0195's plus one predicate.
- **New (7):** each mutates the single line that enforces the claim, and the test assertion is
  specific. `runtime-cannot-insert-preparation` reds with the forged text a reviewer would read.
- **Not weakened, but changed:** an interrupted submit used to stop with "needs recovery"; it is now
  retried after retiring the orphan. A second author saving the same supplier change is now refused
  at save, not at submit. Both are stricter or equal.
- **Gap:** no test for a dead claim (B1), for an admission forged during the pass, or for the
  worker's own unflagged admission (B2); no control on `0200:323`.

### 6. FORCE RLS tables written by a definer function owned by a non-superuser installer

I cannot settle this by reading; it depends on the installer role's attributes.

What the code shows:
- The two written tables are `FORCE ROW LEVEL SECURITY` (`0004:884-886`). Their INSERT policies are
  `TO north_star_runtime` only (`0004:951-972`). The pilot loop adds the verifier to a policy only
  where the verifier holds INSERT (`0200:452-456`), which it does not here.
- The function also reads forced tables whose policies are `TO north_star_runtime` only:
  `current_policy_memberships` (`0025:106`, `:145`), `customization_patches` (`0029:90`),
  `active_release_pointers`, `module_storage_generations` (`0007:72-83`).
- So the functions work only if the owner is superuser, has BYPASSRLS, or inherits
  `north_star_runtime`. Every test opens the admin connection as `postgres`.

This is not new with this packet. `staff_propose_customization` already inserts into forced
`customization_patches` as the owner (`0055:363-379`). `staff_session_principal` already reads
forced `current_policy_memberships` (`0047:53-76`). If the owner were not covered, nobody could sign
in today.

With an uncovered owner the new functions fail closed at the first read: the request raises
`STAFF_REVIEW_AUTHOR_REQUIRED` and the inserter returns `GRANT_LOST`.

One real pilot probe is owed before a first tenant: run the migrations and one request-to-prepared
pass with a `NOSUPERUSER NOBYPASSRLS` owner. If it fails, add owner-scoped policies or grant the
owner inherited membership; do not weaken FORCE. Not a blocker for this packet.

### 7. Integration

See I1-I4.

## What I did not check

- Nothing was executed: no tests, controls, typecheck, or hosted runs. Every "MUTATION_RED" in the
  record is taken from the record.
- The materializer's behaviour with a generation left `PREPARING` after a kill.
- Whether forged evidence alone (no admission) makes the worker's own `executeSemanticCandidateAndPersist`
  fail or accept the existing row. The worker still runs verification in that case.
- How a 55P03 lock timeout is reported by `activateApprovedAttempt` now that the publisher sets a
  30 s lock timeout for every `#locked` call, not only the request step (`staff-publisher.ts:141`).
- `staff_role_holder_losses` output against the old admin read, row for row.
- The ~30 browser suites that use the drafting fixture.
- `db/schema.snapshot.json` (1,150 lines), beyond noting it must be regenerated.
- Session rotation: whether a normal re-authentication marks the old family revoked, which would turn
  a pending request into `SESSION_ENDED`.
- `test/postgres/staff-review-requests.test.ts` lines 1-150 (setup helpers).
- The full bodies of OWNER-SEAT-3's `0201` and batch `0200`, beyond which functions they define.
- Whether any existing pilot database holds runtime-inserted preparations with a NULL patch id from
  before this migration; those stay offered as "historical" (`0200:509`).

## Owner rulings

1. **Who carries the upgrade inserter (I1).** Recommended: OWNER-SEAT-3 adapts, since it lands after
   and this packet's revoke is the security fix. It gets a verifier-only definer inserter for upgrade
   preparations; the runtime grant is not restored.
2. **Turn ERP drafting on in a pilot before vertical B? (N1).** Recommended: ship with
   `STAFF_ERP_DRAFTING=off` until the three screens show request status and a refusal reason, or add
   the status line to this packet. Otherwise a second author's change disappears silently for up to
   23 h.
3. **Lapsed and withdrawn reviews (N7).** Recommended: vertical B lets the author re-send by
   superseding the old preparation; until then the screen should say the change must be re-drafted
   after 23 h.
4. **Non-superuser installer probe (check 6).** Recommended: one hosted or sandbox run with a
   `NOSUPERUSER NOBYPASSRLS` owner before the first tenant, as its own small packet.


===== REVIEW OF OWNER-SEAT-3 =====
VERDICT: ACCEPT 78feef45871ffc4d4f16a25a2ffdf174e0dad76c

Reviewed: origin/packet/OWNER-SEAT-3 at its tip 78feef458 (one manifest-only commit after the status commit f5097e2c4), read-only in ~/2rain-fix242 (`git fetch`, `git show`, `git diff`, `git log`, `git grep`). Read in full: `git diff ca8941b57..78feef458` (19 files, +1019/-109), migration 0201 as a whole (290 lines), the earlier review OWNER-SEAT-3.md (the only OWNER-SEAT-3 review on disk). Nothing was executed: every statement is from reading. Independent of the writer.

Why ACCEPT: no authority leak, cross-tenant reach, self-appointment, own-work approval, weakened test or false control was found. Every round-1 item is closed in code. What is wrong is the record (R1, R2) and three fail-closed staging behaviours (M1 to M3). None of them is a production defect in approval authority, so none blocks. R1 and R2 must be fixed before the branch is merged, because CI's record check will red on R2 and nothing in the branch proves round 2 ran.

Note on the brief: it names 1cb9d3caa as the code head. That is the round-1 code head and the stale `head` in the record-claim. The round-2 code is 1f1202ca1..69c8a28ee; the tip is 78feef458.

## Record defects (fix before merge; not blocking the verdict)

R1. The round-2 gate line is still the literal `RESULTS_ROUND2`.
`docs/execution/packets/OWNER-SEAT-3.md:54` at the tip. Line 3 still says "review fixes done; gates green in lane". There is no newer tip that fills it. Unproven by any recorded run, therefore:
- Both test files green after the round-2 changes: `staff-approver-raise` (was 313 s; round 2 adds five worker passes, a second runtime boot, 62 accounts and three list calls) and `staff-second-approver` (adds a runtime boot and a pass). Their times against the 480 s shard budget are unknown.
- The other files 0201 now affects: `staff-decision-registry` (0201 replaces `staff_review_choices`, the 64-row worklist), `staff-owner-seat-journey`, `staff-owner-seat-boundaries`. The record's line 55 carries only `staff-company-memberships` and `staff-published-assignment` forward, both from round-1 code.
- All 8 round-2 controls red as declared and restored. The last commit (78feef458) changes `removal-terms-exact` because the earlier mutation did not red, so that control at least has never been recorded red in its final form.
- The 5 round-1 controls and the 4 re-pointed controls on round-2 code. Line 55 calls this "unchanged evidence", but 0201 and the test changed under them. By reading, all 17 `original` strings still occur exactly once in their target file (counted with a script over `git show`), and the kill assertions are unchanged.
- `check:schema` against the new snapshot (one new function, one changed signature, three changed bodies), typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` and `CLASSIFIED = 1371` (`expected-red-live-target.test.ts:814`; +3 is consistent with the three new migration-targeted entries).
Fix: run them and replace line 54 with real counts and times.

R2. The record-claim is stale.
`OWNER-SEAT-3.md:64`: `head` is 1cb9d3caa and `changedPaths` lacks six files round 2 touched: `apps/api/src/staff-identity.ts`, `apps/api/src/staff-main.ts`, `apps/web/src/component-registry.ts`, `apps/web/src/surface-runtime.ts`, `packages/postgres-provider/src/staff-field-preview.ts`, `docs/operations/staff-signin.md`. Record-claim fidelity will fail. Fix with R1.

## Medium (fail closed and announced; fix here or list as follow-ups)

M1. Every staging refusal is now remembered, not only one that prepared storage.
`customization-service.ts:3457` stores the result for any refusal or failure; `:3404` then skips the upgrade for as long as pointer, fence and release stand.
- Scenario: the new release adds a stored computation to a record type that holds rows (`assertStoredComputationsOnEmptyTables`, before any storage is prepared), or a calculation example fails once in the sandbox. The owner clears the rows. Before round 2 the next pass staged it. Now nothing happens until an operator restarts the worker; the only other trigger, a design going live, makes the drafted upgrade stale. The packet's promise is "no operator".
- The notice is truthful ("tries again only after the live application changes or the worker restarts", `:3479-3481`), so this is not a false statement.
- Smallest fix: remember only when storage was prepared in that attempt (set a flag after `#prepareStorage`, `:3689`), or drop a memory entry after 30 minutes.

M2. The downgrade check compares when each release was first recorded for the tenant, not which release is newer.
`#olderThanLiveBase` (`:3489-3510`) uses `tenant_releases.created_at` of the two base rows.
- Misses a downgrade: a tenant created on release N+1 that never ran N. The deployment is rolled back to N; N's base row is created now, later than N+1's, so `older` is false and the drafted way back is staged as an ordinary upgrade decision. A separate approver must still approve it, so no authority is bypassed. The record's claim 7 is worded "recorded before", which is exactly true and no wider.
- Refuses a real upgrade: N+1 booted once as a trial, the tenant went back to N, a hotfix N' went live, then N+1 is deployed. N+1's row is older than N', so the upgrade is never staged, and this refusal is written to stderr only (`:3393-3402` does not record it for Customize).
- Smallest fix: compare the package versions of the two releases, or label the staged decision as a downgrade; record the refusal for the owner.
- Partly traced: I did not read how base rows are created (`#releaseIdForRoot`).

M3. Errors treated as passing are not remembered, so storage can still be prepared on every pass.
`transientStagingError` (`:627-650`) rethrows SQLSTATE classes 08, 28, 53, 57, deadlock and serialization failure. The test proves a second storage prepare for the same target succeeds when no preparation row exists (`staff-approver-raise.test.ts`: one generation after the refused passes, then the real staging prepares another).
- Scenario: admission after `#prepareStorage` hits a statement timeout (57014) every time. Each 30 s pass prepares a new storage generation and its inert table: the round-1 F1 growth, for this class of error.
- Each worker restart also adds one generation per refused upgrade, and nothing in this branch retires a generation that never got a preparation row.
- Smallest fix: count passing errors per upgrade and remember after three; retire orphan generations (STAFF-DRAFTS-1 has `#retireGeneration`).

## Low

L1. Log noise. A held upgrade and a refused downgrade are written to stderr on every pass (`staff-main.ts:220-228`): 2,880 lines a day each. Write once per change of state.
L2. The storage-login refusal swallows its cause (`customization-service.ts:3413`, bare `catch`). A dropped connection reads "an operator must correct the worker's storage login", and the real error is logged nowhere. Put the cause in the stderr line.
L3. A staging notice can outlive its worker. `#resolveStagingRefusal` clears only this release's row (`:3524`); a refusal recorded by a worker of a release that is later replaced in the deployment stays on Customize until the live release changes. `staff-field-preview.ts:219-228` reads by live release only.
L4. The Customize status heading for a staging refusal is "Platform upgrade refused" with the raw code before the sentence (`customize-screen.ts:1539`, via the widened read at `customization-service.ts:1635`). The builder page has the right heading. An ERP boot of the new release also clears the row (`:954`, no staging filter) until the next worker pass writes it back (`:3406`): a gap of up to 30 s, self-healing.
L5. On the terms screen the removal sentence sits under the label "unlocks" (keys are rendered as labels, `staff-identity-http.ts:181-183`). The sentence itself is true.
L6. "every 30 seconds by default" is fixed text in an IMMUTABLE function (`0201:98`); a deployment with another `STAFF_WORKER_INTERVAL_SECONDS` still reads 30. "by default" keeps it true.
L7. Still open and listed in the record: F6, F7 (a refused decision stays "Confirmed" unless the page is open at 35 s or 95 s, or Find receipt is pressed; the removal terms now tell the owner to check), F9, F11.

## The seven checks

1. Review items closed.
- One-company terms: `0201:77-92`. For a person with no all-companies role the text is "They approve releases, upgrades and designs only while they hold a staff role for all companies; they hold none now, so they cannot approve those until you give them one. With a staff role for one company only, they can still retry or cancel that company's workflows and decide its workflow approval steps (when they also hold that step's permission)." Matches the round-1 trace (0156 accepts a company membership for company-scoped decisions). Design reviewers get the designs-only form; the test asserts the exact string by equality.
- Removal terms: `0201:96-99`, used for both `approver remove` and `reviewer remove` (`:129`, `:134`); a removal no longer carries the role sentence (`:82`) or the design-review "unlocks" text (F9, third item). True: applied by the worker's next pass, not at confirming; refusals are terminal and readable by receipt.
- Failed staging remembered: `customization-service.ts:3403-3409, 3457`; worker memory at `staff-main.ts:197`; passed through `staff-decisions.ts:676`. Shown: `:3458` records, `staff-field-preview.ts:212-228` reads, `component-registry.ts:2575-2584` renders, escaped. The recorded diagnostic holds the plain message only, never the raw `reason` of an unexpected failure (`:3472-3485`). See M1 and M3 for the edges.
- People paging and search: `0201:146-164` (search, cursor, 52 rows), `:170-187` (own slice after pending work), `staff-identity.ts:491-531` (50 shown plus a `more` row), `staff-identity-http.ts:75-93` (screen). Paging loses nobody: at most one of the 52 rows (the owner) is dropped by the terms reader, so 51 survive whenever more exist, and the cursor is the 50th shown.
- Staff ID: `0201:125-126`; the name is cut to 80 so the id survives the 160-character label cut (`:185`). It is the same id the invite screen prints as "Staff ID" (`staff-identity-http.ts:209`).
- Downgrade never staged: `:3388, 3393-3402`, with the limits in M2.
- Storage login fully checked first: `staff-publisher.ts:149-153` passes `checkMaterializer` (the full `assertMaterializerLogin`); `customization-service.ts:3411-3431` runs it before `prepareUpgradeReview` and continues without preparing on any failure.
- F8: an unmapped reason reads "the decision was refused" (`staff-identity-http.ts:66`, own-property lookup).

2. The trigger (`0201:23-29, 60-64`; unchanged since round 1).
- It admits an unchanged event only when the new value is eligible=true, the person's latest event was written by a `reviewer` proof, and the event's authority id is a proof of the same tenant with kind `approver`, outcome `appoint` and targets exactly that person. Everything else unchanged is still refused.
- Events are inserted only by `set_release_approver_eligibility` (definer, no grant; the table has SELECT only for the runtime role). Its callers: the 0192 and 0200 consume functions (authority id = the proof id, `0200:57-58`), the 0192 owner seat, and one runtime bootstrap call that passes eligible=true with a non-proof id, which the clause still refuses over an eligible person.
- `authority_event_id` is unique, so a proof makes one event; a `not-applied` proof never makes one, because its receipt makes any replay return early (`0201:217-226`).
- Self-appointment: refused in the terms reader (`0201:111`) at signing and at consume, and again in consume (`0200:51`). Cross-tenant: proof, list and terms are bound to the tenant. Own work: the chain-author checks are untouched by this diff.

3. Terminal receipts (`0201:199-265`).
- The success receipt and the consume run in one sub-block (`:243-249`). If consume raises, the block rolls back both, then the `not-applied` receipt is written (`:250-254`). So a `not-applied` receipt never coexists with an effect.
- Only `raise_exception` and `check_violation` are caught; any other error leaves the whole transaction to roll back and retry, with no receipt.
- A success receipt exists only if consume returned, and consume's insert either changes eligibility or raises. So "Decision recorded" never covers a decision that did nothing.
- The reader skips the authority check only for the signer's own `not-applied` proof (`:271-278`) and hides `decidedAt` for any refusal (`:287`).
- Remaining gap is on the screen, not in the data: F7.

4. People list.
- Tenant: the list reads `staff_accounts` for (t,e) only (`0201:150`). The cursor row is looked up inside (t,e) (`:158-160`); an id from another tenant gives no row, the comparison is NULL and the people list is empty. Search only narrows by name.
- Both settings are transaction-local (`staff-identity.ts:501-504` inside `scoped`, which wraps BEGIN/COMMIT) and validated first (`:492-499`): string of at most 64, and a lower-case uuid or empty.
- Every listed person still passes the terms reader with the viewer's authority (`0201:183`), so a non-owner gets no people and no `more` row.
- Pending decisions: kinds other than `approver` keep their own 64 rows, ordered first (`:178, 181`); people can no longer take those places, and the search and cursor are read only by `staff_approver_choices`. The screen redraws pending work on every people page.

5. Controls and tests.
- All 13 trace as genuine: each mutation reaches the declared assertion first. `staging-refusal-remembered` depends on a second storage prepare succeeding, which the unmutated test itself requires. `older-worker-no-downgrade` depends on the downgrade staging cleanly once the check is off: plausible (no-storage path), not confirmed without a run.
- The 4 re-pointed controls keep the same mutation on live 0201 text, each `original` present once.
- No test was weakened: the removal assertion went from a regex to the whole sentence, labels to Staff ID, and the rest is additions.
- `.github/workflows/ci.yml` Critical read: against base 6571e075e the whole change is 4 added lines, `140,` in the PostgreSQL shard matrix and a `Run PostgreSQL shard 140` step identical in shape to 139's. No trigger, permission, secret, action or timeout changes. Round 2 does not touch it.

6. See R1.

7. Merge hazards.
- Migration SQL: no function is defined both here and in the other two branches. batch-246b's 0201 defines `stock_books_write`, its 0202 `ledger_record_pl`. STAFF-DRAFTS-1's `0200_staff_review_requests` (itself colliding with `0200_staff_second_approver`) replaces `staff_release_terms` (the 0195 copy) and `staff_configure_store_writers`; this 0201 replaces neither. This 0201 replaces `assign_release_approver_policy_version`, `staff_reviewer_target`, `staff_review_choices`, `staff_apply_decision`, `staff_read_decision_receipt`, which neither other branch touches. So the SQL work is renumbering, not hand-merging: this file becomes 0203 or later and must sort after `0200_staff_second_approver`; six `file` fields in four manifests name 0201; the snapshot must be regenerated.
- STAFF-DRAFTS-1 does not contain OWNER-SEAT-2 (merge base ff09e226c). If its migration is numbered after this one, its `staff_release_terms` still wins over 0195's only, which is what it intends.
- TypeScript, by hand, against STAFF-DRAFTS-1: `#approveOrStage` in `customization-service.ts` (it rewrites the function and moves admission into `#admitChange`; this packet's existing-preparation lookup at `:3578-3597` and the `afterStagedStorage` seam at `:3693` must be re-placed in the stage branch); `runStaffWorkerPass` in `staff-decisions.ts` (both append a last step and change the return: `staged` here, `reviews` there); the publisher object and the `seams` type in `openStaffPublisher` (`stageDraftedUpgrades` and `afterStagedStorage` here, `prepareRequestedReviews`, `afterReviewStorageStaged`, `releaseLockTimeoutMilliseconds` there); the worker object and stderr loop in `staff-main.ts`; the `givenUp` list in `staffFieldPreview`; `StaffPublisher` and `ActivationWorker` interfaces; the fixture's `activations` helper.
- Against batch-246b: `#approveOrStage` again (it adds the calculation-example and use checks around admission), `component-registry.ts` notices, `staff-main.ts`, `staff-browser-fixture.ts` (137 changed lines there), `staff-second-approver.test.ts`, and the one-paragraph `docs/operations/staff-signin.md` (a whole-paragraph conflict).
- Shards: batch-246b already uses 140 to 152 and gave `staff-second-approver` shard 152 "at its measured time"; this packet lengthens that test. Move the new journey to 153, re-measure 152, keep `package.json` lists in producer order, recount `CLASSIFIED`.

## Not checked

- Anything by execution (see R1).
- `#state`, `#releaseIdForRoot`, `ensureReleaseAdmitted`, `assertMaterializerLogin` and the materializer's `prepare` bodies; what retires or expires an unused storage generation.
- That staging the downgrade succeeds when the check is off (decides `older-worker-no-downgrade`).
- The worker's mapping of a `not-applied` result to `refused` (unchanged in this diff; taken from round 1).
- Shard time of the two lengthened tests.
- The other branches beyond the names of what they define and the hunks that overlap.
- The advisor model was consulted once and timed out; this read has no second opinion.

## Rulings for the owner

1. After any refusal, staging waits for a worker restart (M1). Recommended: retry by itself when no storage was prepared, and after 30 minutes otherwise.
2. "Older release" is judged by first-recorded time (M2). Recommended: judge by package version and show a refused downgrade on Customize.
3. A refused decision on other kinds still retries to expiry (carried over). Recommended: unchanged, extend later.
4. One owner can remove another owner's approver standing (carried over, still open). Recommended: decide before a customer has two owners.
