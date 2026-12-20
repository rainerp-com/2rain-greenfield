FIX LANE OWNER-SEAT-3. Continue branch packet/OWNER-SEAT-3 from its current tip (git fetch origin; git switch packet/OWNER-SEAT-3; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/OWNER-SEAT-3.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR: the tip is now ca8941b57. B1 and B2 of the review below are already DONE (the refusal control was split, results written): do not redo them. This is one short round.
RULINGS (final): staging an upgrade, including inert storage, runs even under STAFF_WORKER_UPGRADES=hold: keep and document. Refused reviewer and approver decisions are final; the other kinds keep retrying until expiry. A person whose only role is in one company keeps signing workflow retry and cancel for that company: keep the behaviour, fix the sentence. Whether one owner may remove another owner's approver standing is left for the owner: change nothing, list it.
DO:
 1. M1 and M2: make both sentences in migration 0201 (still unmerged, amend in place) true in every case, with a test on the exact terms for a one-company person and for removal.
 2. A persistently refused upgrade must not prepare storage again on every 30 s pass: remember the refusal for that target and live pointer and try again only when something changed. 
 3. A refused or failed staging is shown to the owner where upgrades are listed, in a plain sentence, not only in the worker's log.
 4. The pending list: staged upgrades are never pushed out by people; more than 64 names says so and can be searched or paged.
 5. Two people with the same display name can be told apart when choosing (show the sign-in identifier the owner already sees when inviting; if there is none, show the invitation date).
 6. Trace the possible downgrade: an older release's worker starting after an upgrade must not stage the old base. Prove by a test that it is refused, or fix it.
 7. Trace whether the staging path must call the publisher's checkMaterializer(); add it if the materializer session check can be missed.
No new permission or grant. Lanes STAFF-DRAFTS-1 and HARDEN-1 also edit staff-decisions.ts and staff-main.ts: keep edits minimal. REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE ce0896ee2ae414ff5e2a7f1fc0bcc9f2265217db

Reviewed: origin/packet/OWNER-SEAT-3 at ce0896ee2 against 6571e075e (20 files, +1234/-52), read-only in ~/2rain-fix242 (`git fetch`, `git show`, `git diff` only). Nothing was executed: every statement below comes from reading code, not from a run. Independent of the writer.

Why REVISE: no authority leak, cross-tenant reach, self-approval route, new grant or weakened test was found, and the production code for the four build items reads correct. The packet is sent back for two evidence defects on a Critical packet, both cheap to fix: one of the four controls the brief mandated does not die for the reason it declares (B1), and the record carries no gate results at all (B2). Fix M1 and M2 in the same pass.

## Blocking

B1. Control `refused-decision-shown-not-applied` is not genuine for its declared reason.
`test/evidence/OWNER-SEAT-3.expected-red.json` (entry 2) replaces `not_applied := 'reviewed decision changed'; END IF;` with `NULL; END IF;` in `db/migrations/0201_staff_approver_raise.sql:184-186`. With that mutation the changed decision is not left "awaiting" (as the record says); it is applied.
- Trace through test step 4 (`test/postgres/staff-approver-raise.test.ts:343-372`): the first proof makes "Later person" a design reviewer. The second proof (`approver appoint`, signed while they had no role) now has different terms, but the mutated code falls through to the consume block (`0201:187-193`), and the new trigger clause (`0201:58-62`) admits it as a raise.
- The verifier returns `recorded` for both, so the test dies at the unmessaged `deepEqual(..., ['recorded','refused'])` on line 358, not at "a refused decision is not shown as not applied" on line 368. The expected-red runner matches `expected` against the failure message, so this control cannot reproduce as declared.
- Smallest fix: mutate to `RAISE EXCEPTION 'reviewed decision changed'; END IF;` (the pre-0201 behaviour). The verifier then refuses and rolls back, no receipt is written, Find receipt shows "Awaiting decision processing." and line 368 fires. Correct the record's description to match.
- Worth keeping what the bad mutation showed as a fifth control: "a decision whose terms changed after review is never applied", killed by line 358 with a message added to that assert.

B2. The record has no gate evidence.
`docs/execution/packets/OWNER-SEAT-3.md:40` is the literal text `RESULTS_PLACEHOLDER`, the tip commit is titled "packet record (draft)", and line 3 says "gates green in lane". Nothing in the branch says which PostgreSQL files, controls, typecheck or lint ran, or with what counts. Fix: run the brief's gates and fill the section with real counts, including each of the four controls run red (after B1) and `regen-shared --check`. If the lane's final message already carried real counts, this clears by copying them into the record; B1 alone carries the verdict. (`CLASSIFIED` 1364 to 1367 is consistent with three of the four new entries targeting migrations; not run.)

## Should fix in the same revision

M1. A term shown to the owner is false for one case.
`0201:75-79` tells the owner that a person with no all-companies role "cannot decide until you give them one (roles for one company are not enough)"; the ADR amendment repeats it.
- The brief's item 4 told the lane to write this sentence, so the brief is what is wrong; the lane followed it.
- Traced here: `retry` decisions are company-required (`0092:76-79`), and `staff_require_decision_authority` (`0156:517-528`) accepts a membership of that company. So a full approver with only a company role can sign workflow retry/cancel for that company. `workflow_apply_remedy` (`0192`) checks eligibility only. Workflow approval steps going by the step's permission is taken from the OWNER-SEAT-2 review, not re-traced.
- Scenario: the owner names a branch manager who holds only a role for company B, reads "they cannot decide", and confirms thinking it is inert. That person can now retry or cancel suspended workflows in company B.
- Smallest fix: reword to "They approve releases, upgrades and designs only while they hold a staff role for all companies. With a role for one company they can still retry or cancel that company's workflows and decide its workflow approval steps."

M2. The removal term overstates.
`0201:110` says "removal takes effect at once". It takes effect when the worker applies the decision (next pass, 30 s by default), and not at all if the verifier refuses it. Until then the person can still approve. Stored approvals are safe in a single pass because decisions run before activations. Reword to "takes effect within a minute, when the staff worker applies it; check the receipt".

## Follow-ups (announce themselves or fail closed)

F1. A persistently refused storage-changing upgrade prepares storage again every pass.
In the stage branch (`customization-service.ts:3493-3497`), `#prepareStorage` writes a storage generation and applies its inert DDL before `admit()` and before the preparation row exists. If admission (or anything after it) refuses, the next pass 30 s later finds no existing preparation and does it all again. If a repeat storage prepare for the same target succeeds (not confirmed, see Not checked) that is up to 2,880 generations a day; if it refuses, the upgrade can never be staged. Either way each pass runs a full reproduce under the release-scope advisory lock that Customize writers also take. The record lists only "repeats the check each pass". Fix: keep refused (upgrade, pointer, fence) in the worker like `failures` and retry on a slow cadence, or admit before preparing storage.

F2. Nobody is told that an upgrade could not be staged.
`staff-main.ts:199-201` writes `staged` only into the stdout JSON line; `refused` and `FAILED` get no stderr line, exit code or Customize notice (activations get all three). The owner just never sees the upgrade. Add a stderr line and the waiting notice.

F3. The people list can push real pending decisions off the screen, and is cut at 64.
`staff_approver_choices` (`0201:120-129`) returns the latest invitation expiry as `created_at`. Invitations expire 24 h after issue (`staff-identity.ts:254-257`), so recently invited people sort ahead of every pending preparation in `staff_review_choices`' one global `ORDER BY created_at DESC LIMIT 64` (`0092:257-263`), which is applied before per-viewer filtering.
- Scenario: a 70-person company onboards its staff on the day an upgrade is staged. Sixty-four people rows fill the cut; for a non-owner approver all of them are then dropped by the authority check, so "Find pending decisions" shows nothing and the staged upgrade is reachable only by typing its id.
- The list itself is the first 64 active people by name with no search; later names cannot be picked.
- Smallest fix: return `'-infinity'` as `created_at` so people always sort after pending work. Add search or paging later.

F4. The list cannot tell two people with the same name apart.
"sign-in name" is the display name repeated (`0201:106-107`), and `display_name` is not unique (`0045:24`). Two "Sam Lee" accounts are identical lines and the owner may give full approval authority to the wrong one. Add a distinguishing fact (recovery contact tail, enrolment date or roles held).

F5. Staging skips the publisher's materializer-login check.
`staff-publisher.ts:147` calls `service.stageDraftedUpgrades()` directly, while `activateApprovedAttempt` (`:142`) awaits `checkMaterializer()` first. The comment at `:108-111` promises "a login that starts working later is still checked before it is used". The storage branch uses that login. The materializer's own per-session check (role, not superuser, no bypassrls/createrole) still runs, so the gap is only the stricter part (session_user, createdb/replication, no membership in other staff roles). One-line fix: await `checkMaterializer()` first.

F6. The staging lookup has no freshness bound beyond pointer and fence.
The brief said "existing unexpired preparation". The lookup (`customization-service.ts:3379-3401`) returns the same preparation for as long as the fence stands, although its storage generation expires after 23 h (`:2908`). I found nothing that refuses an expired generation for an upgrade (only the design-path terms reader, `0195:63-65`, checks it), so this is not a stall today. Record the decision, or it becomes one the day something enforces expiry. Existing preparations are also returned without re-running the checks (reproduction, stored computations on empty tables, calculation examples); that matches the existing gap between approval and activation.

F7. "Confirmed" still stays on screen in some cases.
The line changes only if the page stays open and the receipt exists at 35 s or 95 s (`staff-identity-http.ts:65-71, 189-193`); the timers are untested (the test presses Find receipt). Refusals raised before the terms are read (session ended, proof expired), deadlocks and unique violations are not terminal: they retry until expiry and then read "expired" only on a manual Find receipt.

F8. An unmapped refusal reason is shown verbatim.
`reasons[reason]||reason` (`staff-identity-http.ts:64`) shows raw exception text, for example "decision scope refused" or a check-constraint message naming an internal relation. Only the signer of that proof can read it, it is capped at 200 characters and rendered as text, so nothing sensitive leaks. Map unknown reasons to "the decision was refused".

F9. OWNER-SEAT-2 follow-ups still open and not stated in the record.
- Activation has no chain-author check for upgrades (`customization-service.ts:3597-3610` joins the patch only through `staff_review_patch_id`, NULL for upgrades). The decision path still covers it at review and at consume, and nothing else writes staff approvals.
- The terms still omit that full eligibility protects a person from being managed by a non-eligible manager (0047).
- `reviewer remove` terms still show the design-review "unlocks" sentence on a removal.

F10. An old worker may stage a downgrade (partly traced).
`#prepareReplay` (`customization-service.ts:986-1000`) drafts a replay whenever the live base differs from the booting release's base; I saw no newer-than check there, only package and language identity. If an older release's runtime boots after an upgrade went live (a rollback or a straggler in a rolling deploy), it drafts live -> old base, and that release's worker now stages it by itself as an "Approve customization" decision. Before this packet that draft sat unseen. A person must still approve it and the lineage check at consume (`assertDecisionKeepsLineage`) may refuse it; I did not trace that far. Fix or record: stage only when the worker's release is newer than the live base, or label the decision as a downgrade.

F11. Low: the success receipt for `reviewer`/`approver` is now inserted inside a subtransaction (`0201:187-193`), so its `xmin` is not the top-level xid that the replay guard compares (`0201:167`). Only a second apply of the same proof in one transaction would notice; the verifier never does that.

## What I traced and found sound

1. Raise and lower.
- The trigger clause admits only eligible=true over a latest event written by a `reviewer` proof, with an `approver appoint` proof of the same tenant naming exactly that person (`0201:21-28, 58-62`). `authority_event_id` is UNIQUE (0004:51), so a proof makes one event. `set_release_approver_eligibility` has no grant, and the trigger function keeps its attributes (not definer, `search_path=pg_catalog`, PUBLIC revoked in 0004).
- After the raise the latest event's authority is the `approver` proof, so the person is no longer design-only, and the policy version bumps.
- Lowering: `reviewer appoint` returns no terms while the person is eligible, before signing and again at consume.
- Two proofs for one person: the session lock serializes; the loser gets a terminal `not-applied` (target unavailable or terms changed, because `now` and `label` are in the digest).
2. Refused decisions.
- The receipt is written in the committed transaction; the worker throws after commit (`staff-decisions.ts:212`); the proof leaves the pending list (0055:355), so it cannot apply later.
- The reader skips the authority check only for the signer's own `not-applied` proof, with a live session in the same tenant and environment.
- The constraint swap is safe for existing rows (NULL reason passes).
3. Staging.
- It runs in the staff worker on the same publishing login, runtime, materializer and verifier pools as activation; no new role.
- It is serialized by the release-scope session advisory lock, with the lookup inside the lock.
- It is scoped to the service's tenant and environment, source = live release, base = the worker's own release. `UNIQUE(source, base)` (0032:17) means at most one upgrade matches, so one bad upgrade cannot starve another.
- The first staging runs every check `approve` runs, after the repair that proves the live pointer verified. A failure is caught and the pass still returns; staging runs last.
4. Independence.
- Chain authors are refused by `staff_release_target` over all `patchIds` at review and consume (untouched).
- Self-appointment is refused in authority, terms and consume.
- Proof, choices and trigger are tenant-bound.
- Removal bumps the policy version, the stored approval is REFUSED, and re-appointment does not revive it (test steps 7-8).
5. List: owner-only (authority is checked per row), one tenant and environment, `status='active'`, AI employees and automations excluded, owner and full approvers dropped by the terms reader.
6. Grants: none. Three new functions, all invoker, `search_path=pg_catalog,pg_temp`, PUBLIC revoked; the snapshot shows EXECUTE for the owner only. The two replaced definer functions keep signature, definer and search_path.
7. Controls.
- `approver-raise-takes-effect` and `removed-approver-stored-approval` trace as genuine. The second mutates the removal decision, not the activation guard, as the record says.
- `upgrade-staged-once` is plausible but not confirmed without a run: it needs a second storage prepare for the same target to succeed.
- The four re-pointed controls (OWNER-SEAT-2 one, X42-S0 one, X42-S2 two) keep the same mutation on the live 0201 text. No remaining control targets the superseded 0118 or 0005 bodies that I could find.
- No test, control or limit was weakened. The OWNER-SEAT-2 test lost its direct service call and gained the worker pass.
- Debt: the new journey's body stages, approves and activates only through the release boot, worker passes and the screen. Its direct calls are `runDecisionVerifier` (the worker's own first step), one expected-rejection probe, reads, and fixture setup in lines 61-149 (a second tenant, a stock location, ageing the sign-in rate window as other staff tests do). Retiring the debt is fair once B2 shows the test ran green.

## Not checked

- Anything by execution: tests, controls, typecheck, lint, `regen-shared --check`, shard timing, the architecture gate.
- Whether a second `materializer.prepare` for the same target succeeds (decides control 3 and the growth in F1).
- The `/receipt` server handler beyond its call into `staff_read_decision_receipt`.
- Re-drafting after a design goes live between draft and decision (the staged upgrade goes stale until the next boot).
- The ci.yml shard edit beyond reading its four lines.
- Migration renumbering: 0201 and shard 140 are provisional; four manifests name 0201 in six `file` fields.
- AGENTS.md was read for record, Critical-path and migration rules only (record is 45 lines, under the 80 cap); not a full doctrine audit.

## Rulings for the owner

1. Staging runs, and prepares storage (inert DDL), even when the deployment sets `STAFF_WORKER_UPGRADES=hold`. The packet decided hold means "do not go live", not "do not prepare". Recommended: keep, but say so in the deployment notes.
2. A refused `reviewer`/`approver` decision is now final; other decision kinds still retry until they expire. Recommended: accept, and extend to the other kinds later.
3. A full approver with only a one-company role keeps workflow retry/cancel and approval-step power in that company (M1). Recommended: keep the behaviour and fix the wording. The alternative is to require an all-companies role for every approver decision.
4. One owner can remove another owner's approver standing with `approver remove` (carried over from OWNER-SEAT-2, not ruled on). Recommended: decide before a customer has two owners.
