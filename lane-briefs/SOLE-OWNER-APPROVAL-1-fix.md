FIX LANE SOLE-OWNER-APPROVAL-1. Continue branch packet/SOLE-OWNER-APPROVAL-1 from its current tip (git fetch origin; git switch packet/SOLE-OWNER-APPROVAL-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/SOLE-OWNER-APPROVAL-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). An earlier session may still push its record to this branch: git fetch before every push and merge what you find.
 1. FIRST merge origin/packet/STAFF-APPROVAL-MERGE-1 (d1633bd9c or newer) BY MEANING (M2): your migration takes the next free number after its 0205; staff_review_request_status keeps refusal_detail and the UNATTENDED arm; staffReviewRequestSentence keeps both sides; next free shard. Compare every function you re-create with its latest body there.
 2. B1: re-point or rewrite the ten controls by meaning, add the publisher mutation the review names (M3), run all of them red and restored, and run the whole of test/architecture/expected-red-live-target.test.ts.
 3. A person who could approve but is re-enrolling a lost passkey STILL COUNTS as the second person (owner question 2, safe default): the sole-owner rule does not hold while such a person exists. The owner's way forward is to remove them or wait; the sentence says so. Test and control.
 4. M1: no wait and no new block. But the own-approval record and the review page name every approver that was removed, deactivated or sent to recovery in the last 30 days, with who did it and when; a test for each of the four ways. If the business owner later asks for a waiting time it must be one constant to add: keep the predicate in one place.
 5. Everybody who may open Customize sees in its history that a change was approved by its own author (owner question 3).
 6. ADR-0006 says that the rule is not asked again at go-live, and why. Fix the lows that take a few lines; list the others.
 7. Run the unadapted tests that the review names (staff-second-approver, from-blank-purchase) and fill in every gate; no pending text left.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 1e2e7b19c

# SOLE-OWNER-APPROVAL-1 — independent Critical review

Subject `origin/packet/SOLE-OWNER-APPROVAL-1` at `1e2e7b19c`, read as `git diff 7c49eda02..1e2e7b19c` plus the
definitions it relies on. Read-only: nothing was run (no tests, no controls, no pnpm). Every "would red" below is
from reading the code, not from a run.

Short version: the rule itself is built correctly and narrowly. I found no path where a design is approved by its
author without the sole-owner condition holding in the approving transaction, and no path where anything other than
an own, non-upgrade, environment-wide `customize` design loosens. The one blocker is evidence: the packet leaves
10 older controls pointing at code it replaced, so they no longer prove anything, and the live-target gate will
red on 8 of them.

## Blocking

### B1. Ten existing controls are dead at this head (false controls; one architecture gate reds)

Migration 0205 re-creates `staff_release_target` (0092) and `staff_apply_decision` (0204) and the diff rewrites
two TypeScript checks. The manifests that mutate the old text were not moved.

Superseded by 0205 (the mutation edits a definition that a later migration replaces, so on a fresh database the
suite stays green):

| Manifest | Control | Still points at | `original` present in 0205? |
|---|---|---|---|
| OWNER-ACTIVATION-1 | `author-reviews-own-design` | 0092 `staff_release_target` | yes, once |
| OWNER-JOURNEYS-2 | `purchase-author-reviews-own-design` | 0092 `staff_release_target` | yes, once |
| OWNER-SEAT-2 | `second-approver-authored-patch-refused` | 0092 `staff_release_target` | no (line now ends `THEN`) |
| ROLE-PUBLISH-SIGNED-1 | `role-self-approval-accepted` | 0092 `staff_release_target` | no (two-line `IF … END IF;` is gone) |
| OWNER-SEAT-3 | `refused-decision-shown-not-applied` | 0204 `staff_apply_decision` | yes, once |
| OWNER-SEAT-3 | `owner-seat-changed-terms-not-applied` | 0204 `staff_apply_decision` | yes, once |
| X42-S0 | `staff-registry-consume-kind` | 0204 `staff_apply_decision` | yes, once |
| X42-S2 | `x42-s2-post-lock-expiry` | 0204 `staff_apply_decision` | yes, once |

`test/architecture/expected-red-live-target.test.ts:860-867` ("every migration-targeted expected-red control
mutates the live definition") lists exactly these as offenders: a later `CREATE OR REPLACE` of the same function
supersedes (`analyse`, lines 741-779). The lane only moved `CLASSIFIED` 1388 -> 1395 (line 814), which the count
check accepts, so the offenders assertion is what fails.

`original` text no longer exists in the file (the control cannot be applied at all):

- OWNER-ACTIVATION-1 `worker-picks-up-self-approved-row`: `apps/api/src/staff-decisions.ts` no longer has the
  line `AND approval.approving_human_id <> approval.initiating_human_id\n` (now lines 381-386, an `AND ( … OR … )`).
- OWNER-ACTIVATION-2 `publisher-activates-author-approved`: `packages/postgres-provider/src/customization-service.ts`
  no longer has `if (found.rows[0]!.self_approved !== false)\n      throw …` (now lines 4963-4970).

These are the controls that certify the very rule this packet changes ("the author never approves their own
design", "a self-approved row is never picked up", "the publisher refuses an author-approved change"). The brief
says never weaken or delete an existing control; today all ten are void (six of them guard the maker rule itself).
No control sits on 0203's REVOKE/GRANT of the dropped status function (checked).

Smallest fix:
1. Six entries: change `file` to `db/migrations/0205_staff_sole_owner_approval.sql` (text matches once).
2. OWNER-SEAT-2 and ROLE-PUBLISH-SIGNED-1: rewrite `original`/`replacement` against the 0205 body, keeping the
   meaning (the maker/author check removed, or exempted for an appointed approver).
3. The two TypeScript entries: new `original` on the new text. For the worker, drop the whole
   `AND (approval.approving_human_id <> approval.initiating_human_id OR (…))` clause; for the publisher, drop the
   new `if (… self_approved !== false && … sole_owner !== true) throw`. Add one publisher mutation that keeps the
   refusal but replaces `a.staff_own_approval IS NOT NULL` with `true` (line 4942), so "accepted only with the
   record" is certified (today nothing proves that: see M3).
4. Run all ten red, plus the seven new ones, and the live-target test.

## Medium (not blocking)

### M1. One owner can make themself sole, alone, and approve at once (existing appointment rules allow it)

Yes, it is possible, by any of four existing owner-only actions, none of which needs a second person:
- `approver remove` / `reviewer remove` decision: `staff_reviewer_authority` needs only the owner seat and
  `p <> target` (0200:15-23). Passkey-signed; recorded as an eligibility event whose id is the proof.
- Deactivate: `staff-identity.ts:981-1000`, `staff_can_manage` (0047:108-143) lets an owner manage any non-owner
  whose grants and eligibility the owner also holds. Status becomes `inactive`; audited with a reason.
- Recover (same lines): status becomes `pending` until the person enrols again; audited. For that whole interval
  the person does not count.
- Revoking the person's all-companies role (the `revoke` decision, 0118; I did not read its terms): they keep
  eligibility but fail the authority.

After any of these `staff_design_approvers` (0205:34-50) counts zero and the owner is offered their own design
immediately; there is no waiting time. It is visible and recorded in two separate places (the removal's audit row
or proof, and `staff_own_approval`), but the own-approval record says only `approvers: 1`. Nothing on it or on any
screen says "the only other approver was removed four minutes earlier". An owner cannot remove another owner this
way (`staff_can_manage` refuses a subject holding the owner seat; `staff_disable_memberships` likewise).

Rating: Medium. It is inside the owner's stated decision read literally ("as soon as somebody else could approve"),
and the owner already has sole power to remove approvers, but it turns the second-person rule into something the
owner can switch off for one change and back on again. Owner question 1. If the owner wants a brake, the smallest
one is a fixed wait (for example 24 hours, the same length `retireAccess` already uses for `decisions_after`)
after the last time another approver stopped counting, read inside `staff_sole_owner`, or simply recording on
`staff_own_approval` when the last other approver stopped counting and who did it.

### M2. Integration with STAFF-APPROVAL-MERGE-1 (now `d1633bd9c`) must be ported by meaning, not by text

- That branch renumbered: `0204_staff_review_requests`, `0205_staff_approver_raise`. This migration becomes 0206
  there; `claude/batch-247` already holds `0204_bank_completion_review` and `0205_booking_move_open`, so it moves
  again. Every "0203/0204" in the migration comments, the record, ADR-0006 and the manifests moves with it.
- `staff_review_request_status` on the newer base returns a fifth column `refusal_detail` and a new first CASE arm
  `UNATTENDED` (`staff_review_request_unattended`, reviews M2/M3 there). This packet DROPs and re-creates the
  function from the OLD body (0205:220-241). Taken as written it silently removes `UNATTENDED` and
  `refusal_detail`, and `customization-service.ts` there reads `row.refusal_detail`. Port: start from the newer
  body, replace only the `reviewer_available` expression and append the two columns; keep the TypeScript row
  types and both mapping sites (`refusalDetail` plus `selfApprovable`/`ownApproved`).
- `staffReviewRequestSentence` gained an `UNATTENDED` case and detail sentences there; the `PREPARED` and
  `APPROVED` arms this packet edits must be merged by hand.
- `staff_apply_decision`: the newer base's 0205 body is byte-identical to the one this packet copied (I diffed
  the two files), so the one added branch ports unchanged. I also diffed this packet's body against 0204's: the
  only differences are the declared `refused_detail` and the one `ELSIF kind='customize' …` branch.
- `CLASSIFIED` is 1393 there; regenerate, do not add.
- Shard: the new test claims `postgres-156` (420 s); on the newer base 156 is `staff-review-requests` (600 s) and
  157/158 are taken. Give it a new shard.
- BATCH-247A (`4c841848e`) does not contain STAFF-APPROVAL-MERGE-1 at all (its latest `staff_apply_decision` is
  0118). If this packet lands there first, the "0204 body" it copies would bring OWNER-SEAT-3's terminal-receipt
  behaviour and the `refusal_reason` column dependency in by the back door. It must land after
  STAFF-APPROVAL-MERGE-1, never before.

### M3. Nothing proves that go-live accepts a self-approved row only with the record

`customization-service.ts:4942-4966` now accepts `self_approved` when `staff_own_approval IS NOT NULL`. The code
is right, and `staff-owner-activation-recovery.test.ts:470` still asserts that a fabricated author-approved row is
refused, but the control that made that assertion count is one of the dead ones in B1 and no control mutates the
`IS NOT NULL` half. Fix is step 3 of B1. Note on the worker's discovery (`staff-decisions.ts:381-386`): the new
`OR (staff_own_approval IS NOT NULL …)` arm is inert on the real path. `initiating_human_id` is the release's
maker (`staff-decisions.ts:193`), which for a staff review is the worker (per the record; I did not trace the
insert), so `approving <> initiating` is already true for an own approval. Discovery never looked at the patch
author; the enforcing points are the row trigger and the publisher check. A control on the discovery arm's
`IS NOT NULL` half would not go red, so do not add one there.

## Low

- L1. Fail-open shape in the predicate (0205:64-66): `IF NOT has_role OR is_ai OR EXISTS(…) OR count <> 0 THEN
  RETURN NULL`. A NULL from any operand makes the IF not fire and the function grants. Today none can be NULL
  (`staff_has_role` is `SELECT EXISTS`, `is_ai_employee` is `p IS NOT NULL AND EXISTS`, the count starts at 0), so
  this is not reachable; write it the closed way (`IF (has_role AND NOT is_ai AND NOT EXISTS(…) AND count = 0)
  IS NOT TRUE THEN RETURN NULL`).
- L2. `staff_design_approvers` (0205:44-48) treats ANY `raise_exception` from the authority function as "this
  person cannot approve", which is the permissive direction. Today the only one raised is `decision authority
  refused`. Catch only that message and re-raise anything else.
- L3. Lock order. The sole-owner path takes the policy epoch FOR SHARE, then every other account row FOR SHARE
  (0205:60, 40-41). Deactivate/recover takes the subject's account row FOR UPDATE, then the epoch FOR UPDATE
  (`staff-identity.ts:981-990`, 0047:113). Opposite orders: a deadlock is possible; PostgreSQL aborts one side.
  It fails closed (the verifier retries next pass; a deadlock is not `raise_exception`, so it is not made
  terminal). The same locks are now also taken by every drafting-page status read on the runtime login
  (`staff_review_request_status`, 0205:231-232), where `customization-service.ts:3630` swallows the error and the
  line just disappears for that render. Consider a non-locking read for the status path.
- L4. Approval to go-live. The rule is not asked again when the worker makes it live (discovery and
  `activateApprovedAttempt` read only the stored column). I think that is right: the decision is the approval.
  An appointment or removal in between voids stored approvals through the approver policy version (as 0204's own
  terms text says; I did not re-read the kernel's CAS). An enrolment or reinstatement of an already-eligible
  person in between does not void it, so that design goes live self-approved although a second person could by
  then have approved. The window is one worker pass in normal running. Accept, and say so in the ADR.
- L5. The record is truthful but thin on screen. Only the author's own request line says "Approved by you, its
  author … nobody else checked it" (`customization-service.ts:569-571`). A reviewer named later, or anyone
  auditing, has no page that shows which live changes were self-approved; "Find receipt" does not say it. The
  data is there (`release_approvals.staff_own_approval`, immutable: `release_approvals_reject_update/_delete`
  rules, 0004:807-813, and no UPDATE grant). `approvers` is the constant 1. Follow-up: a history list.
- L6. Mixed batch: one decision with an own design and someone else's design relabels the single button "Approve
  my own change" for both (`staff-identity-http.ts:178-200`).
- L7. Test 7's direct-insert check (`staff-sole-owner-approval.test.ts:507-514`) accepts
  `permission denied|violates|null value`, so it passes for any failure and does not show that the trigger
  overwrites a value the runtime sends. Step 12 does show the trigger's behaviour, as superuser.
- L8. The link "name a reviewer" goes to `/staff` (invite a person); the naming itself is on `/decisions`.
  Correct first step for a company of one, but the sentence promises more than the page does.
- L9. The plain 409 answer for a press overtaken by an appointment (`staff-identity-http.ts:576-591`) has no test
  through HTTP: the test calls `staff_issue_decision` in SQL. I did not confirm the database error reaches that
  handler unwrapped (it matches on `code`, `message` and `detail`).
- L10. The record still holds the placeholders `GATES-PENDING` and `RECORD-CLAIM` (known).

## What I attacked and found sound

2. Predicate. `staff_sole_owner` (0205:56-67): NULL on a NULL argument; p must pass the registered `customize`
   authority (membership for all companies, eligibility true, not an automation principal, not an AI employee:
   0156:517-527, 0192:243-248), hold `staff-owner` environment-wide on an active account (0045:145-149), and the
   count of OTHER active accounts of the same tenant and environment that pass the same
   `staff_check_kind_authority` call must be 0. Pending (invited or under recovery) and inactive accounts do not
   count; a design reviewer counts for a design and not for an upgrade (and upgrades are excluded anyway); a
   one-company role does not count (the real check refuses it too); an account still inside its 24-hour
   `decisions_after` wait counts (conservative). There is no expiry or delegation concept on accounts or
   memberships to get wrong. Eligibility is per tenant, accounts per environment: the count is per environment,
   which is where that person could actually sign. An unknown role key simply is not `staff-owner`.
   The same function answers the page, the signing and the verifier (all through `staff_decision_terms` ->
   `staff_release_target`), the row trigger and the status line.
3. Races. The verifier recomputes the terms in the approving transaction (0205:169-170) and the row trigger asks
   again (0205:126); both run after the shared authority lock and epoch share, which an eligibility event takes
   exclusively (0204 `assign_release_approver_policy_version`), and after share-locking every other account row,
   which an enrolment, suspension or reactivation must update. Granting or revoking a role takes the epoch FOR
   UPDATE (`staff_membership_authority`, 0118:78; `staff_can_manage`, 0047:113), so it waits too. The only gap is an operator inserting a brand-new
   account row already `active` after the count; that person would also need an eligibility event, which is
   serialized. Any interleaving left is equivalent to "approved just before the other person arrived".
4. Still two-person. `kind='customize' AND company IS NULL AND upgrade IS NULL AND at least one patch AND every
   patch authored by p` (0205:79-81); the trigger repeats `decision_kind='customize'`, `company_id IS NULL`,
   `customization_upgrade_id IS NULL` (0205:119-123). `staff_issue_decision` and `staff_review_decision` go through the same reader (test steps 7 and 9). So `release` decisions, upgrades, company-scoped kinds
   (`retry`, grants), `reviewer`/`approver` appointments (`target=p` still raises, 0204 `staff_reviewer_target`),
   a release with one foreign patch, AI employees and automation principals are untouched. X30 code is not in the
   diff. An assistant draft counts as the owner's only because its patch is authored by the owner.
5. Runtime login. No new grant. New functions are REVOKEd from PUBLIC; `staff_release_target` and
   `staff_apply_decision` keep their ACLs under CREATE OR REPLACE; the re-created status function gets its
   REVOKE and the single runtime GRANT. All `search_path = pg_catalog, pg_temp`. Proofs and receipts: ALL is
   revoked from the runtime, workflow-worker and identity logins, row security is forced, and an `immutable`
   trigger refuses UPDATE/DELETE/TRUNCATE (0055:34-41), so the signed terms cannot be written or edited by a
   service login. In pilot mode INSERT on `release_approvals` is revoked from the runtime login and given to the
   verifier (0203:593-607). The column is nulled first thing
   in the trigger and set only when a staff proof is bound; `zz_staff_bind_approval` requires that proof's receipt
   to be written in the same transaction (0055:306), which only the verifier-only `staff_apply_decision` does; in
   non-pilot mode it nulls the proof, so no own approval can exist. Trigger order is by name:
   `staff_design_reviewer_scope`, `workflow_bind_release_approval`, `zz_staff_bind_approval`,
   `zz_staff_review_claim`, `zzz_staff_own_approval` (last).
7. `release-approval-service.ts`. Order: `assertCurrentApprover` skips the maker refusal only when `ownApproval`
   AND a staff proof id are both given (lines 256-261, 702-705); the INSERT fires the triggers; then lines
   431-440 refuse unless the returned row carries `staff_own_approval`. Trigger missing, disabled, or column
   absent from `RETURNING *`: the value is null/undefined, `== null` is true, `MAKER_CHECKER_VIOLATION` is thrown
   and the verifier transaction rolls back. It fails closed. The caller never sends the column.
8. The seven new controls each mutate live 0205 text and each has a matching assertion that would turn red
   (checked one by one against the test). `sole-owner-verifier-recheck` is the subtle one: with the mutant the row
   trigger still refuses, `runDecisionVerifier` reports any throw as `refused` (`staff-decisions.ts:750-758`), so
   the first assertion passes and the labelled receipt assertion fails because the transaction rolled back and no
   terminal receipt exists. Genuine. The three adapted tests add an "alone: offered" assertion, then add a
   second approver, and keep the original refusal assertion unchanged; nothing was removed. (Their controls are
   the dead ones in B1.)

## Questions only the business owner can answer

1. Today an owner can remove or switch off the only other approver by themself and then approve their own change
   straight away. Both steps are recorded, but nothing stops it or flags it. Is that acceptable, or should there
   be a wait (say a day) after the other approver stops counting before the owner may approve their own changes?
2. When someone is being re-enrolled after losing their passkey, they cannot approve until they finish, so the
   owner may approve their own changes during that time. Fine, or should a person in recovery still count as the
   second person?
3. Self-approved changes are recorded, but only the owner sees a line saying so. Do you want a list that anyone
   with access can see, showing which live changes nobody else checked?

## Not checked

- Nothing was executed: no PostgreSQL test, no control run, no typecheck. Lane gates are still pending in the record.
- The activation kernel's own check that an appointment voids stored approvals (taken from 0204's terms text).
- Grants and immutability of `staff_decision_proofs.terms` (set through loops/dynamic SQL I did not trace).
- Whether other unadapted tests now fail because an owner alone is offered their own design
  (`staff-second-approver.test.ts:365,504,571`, `from-blank-purchase`, `staff-passkey-review.ts:313`: by reading,
  each has a named reviewer or approver at that point, but I did not confirm that person holds an all-companies
  role there).
- Whether a second owner seat can exist: I found only the install step creating one (`staff-identity.ts:385-405`),
  and recovery asserts exactly one, so I treated "owner" as one person per environment.
- Behaviour with a non-superuser function owner under forced row security.
- The browser page beyond reading the script; the unit tests for the changed sentences.
