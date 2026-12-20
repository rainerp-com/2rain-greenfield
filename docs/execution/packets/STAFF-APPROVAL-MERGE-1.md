# STAFF-APPROVAL-MERGE-1 — OWNER-SEAT-3 and STAFF-DRAFTS-1 merged by hand; both reviews fixed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/STAFF-APPROVAL-MERGE-1` from `claude/batch-246b` (816ec676e) + OWNER-SEAT-3 (957912d6f: results-only over 78feef458) + STAFF-DRAFTS-1 (26a98b43e). Tier: Critical (approvals, grants, migrations). No workflow dispatched. Migrations edited in place and renumbered (none is on main): `0204_staff_review_requests` (STAFF-DRAFTS-1), `0205_staff_approver_raise` (OWNER-SEAT-3); no new migration. Shards 153 (staff-review-requests, alone: 600 s), 154 (staff-approver-raise), 155 (new staff-review-recovery). Stops: none.

## Start
- Existed: two packets rewriting one approval path: OWNER-SEAT-3 stages drafted upgrades from the worker (`stageDraftedUpgrades` → `#approveOrStage(stage)`), inserting the preparation on the runtime login; STAFF-DRAFTS-1 revokes that INSERT in pilot (0203) and prepares requested reviews through a verifier-only inserter.
- Missing: the merge; STAFF-DRAFTS-1 B1/B2/I1/N1-N7 and the installer probe; OWNER-SEAT-3 R1/R2 evidence and M1-M3.
- Built (generic: every owner-built record's Customize change and every platform upgrade): the hand merge; one worker-only evidence witness shared by reviews and upgrades; one verifier-only upgrade inserter; one status line on the three drafting screens (field, refund, role share the Customize banner).
- Follow-ups (listed, not built): retiring the `fixtureHostsStaffDraftWriter` debt (staff erp hosts drafting now; needs both from-blank journeys on the merged tree); owner-scoped FORCE RLS policies for a non-superuser installer; an expired generation's inert column drifts the catalog for every other storage change until a lineage reset (seen in the new test, pre-existing); PUBLISH-SET-2, vertical B, owner-vs-owner standing (stay out).

## The merge, per function (each side survives)
- `#approveOrStage`: batch's calculation re-check, use re-check and `LogicBlockReleaseRefusal` mapping; OWNER-SEAT-3's one-preparation-per-upgrade-pointer-fence lookup and `afterStagedStorage`; the stage branch now admits through the worker and inserts through `staff_insert_upgrade_preparation` (I1).
- `#admitChange` (STAFF-DRAFTS-1's split of `#draft`): carries batch's SANDBOXED-LOGIC-2 sandbox build and returns the change it admits; the worker refuses stored bytes admission would rebuild.
- `runStaffWorkerPass`: `{decisions, activations, staged, reviews}`; staging after activations, requested reviews last (R5).
- `openStaffPublisher`: seams `afterStagedStorage`, `afterReviewStorageStaged`, `releaseLockTimeoutMilliseconds`, `afterReviewCandidateAdmitted`; methods `stageDraftedUpgrades(memory, clock)` (verifier passed in), `prepareRequestedReviews`.
- `staff-main` worker: `staging` memory, verifier pool max 3, LISTEN client, staging stderr lines; ERP drafting now reads the release directory batch moved to (was `app.compiled.json`: start failure).
- `staffFieldPreview` list: give-ups, waits, upgrade staging refusals, and the author's request lines.
- Fixture: batch's debt wrappers kept at one point, OWNER-SEAT-3's release/staging/staged, STAFF-DRAFTS-1's production drafting and request step, a staging clock.
- Terms: `staff_release_terms` = 0195 body + withdrawn + lapsed predicates (0203); 0204's `staff_reviewer_target`, `staff_review_choices`, `staff_apply_decision`, receipt reader untouched; `staff_review_claim` = 0163 body + a row lock (N2).

## Claims
1. B1: a worker process killed after staging storage (SIGKILL, real child process) is recovered: the returned claim is not picked while its storage is staged; the next pass retires it and prepares the request.
2. B2: until a worker recorded its admission, it admits the candidate itself; stored evidence counts only with the digest the worker wrote, before persisting, into `platform.staff_worker_evidence_witness` (no runtime grant). An admission forged while storage is staged is refused `NOT_REPRODUCIBLE`; the worker's own evidence after a cut is accepted. (Re-executing verification to compare is not possible: a second run cannot find its arranged record.)
3. I1: in pilot a platform upgrade is staged, approved by a separate approver and goes live while the runtime login holds no INSERT on preparations or receipts and no inserter; the grant stays revoked.
4. STEP 4: each drafting screen lists the author's latest five requests: sent, being prepared, ready for a reviewer (or nobody else can approve yet), approved, refused and why, withdrawn, lapsed; a lapsed, withdrawn or refused request is sent again on the same base with the same saved patch (no redraft); a lapsed review leaves Decisions.
5. M1: a refused staging retries by itself after 30 s, doubling to at most 30 minutes; one that prepared storage after 30 minutes. M2: older is a lower platform package version; a refused downgrade is shown on Customize. M3: storage a failed staging prepared is retired at once; orphan upgrade storage is retired before staging; the third transient error in a row is remembered.
6. N2 withdraw and approval lock the request rows first; N3 orphans retired one by one, released only when gone or terminal; N4 waiting conditions spend no attempt; N5 LISTEN errors reported and re-opened, a hint during a pass kept; N6 the inserter's author check has a control.

## Decisions
- Merge order 0203 (reviews) before 0204 (raise): neither redefines the other's functions; `renumber-migrations.mjs` order.
- FORCE RLS probe: with a NOSUPERUSER NOBYPASSRLS owner the install fails closed at sign-in (0047, before any 0203 function); with BYPASSRLS, verification fails closed in materializer-owned storage. Fixed by documenting that the installer is a superuser (staff-signin.md) and testing the fail-closed behaviour; owner-scoped policies across the kernel are a follow-up.
- Equal package versions are not a downgrade (a separate approver still decides); the second-approver test bumps the new release to 1.0.1.
- `fixtureHostsStaffDraftWriter` stays recorded (overstates a closed gap; the program retires it).
- A calculation failing its examples at the worker is `NOT_REPRODUCIBLE`; any verification integrity error there is too.
- Re-pointed: STAFF-DRAFTS-1 `worker-trusts-runtime-admission`, OWNER-SEAT-3 `staging-refusal-remembered`, BUILDER-PENDING-1 (renamed variable keeps it single), SANDBOXED-LOGIC-2 (shared helper keeps one victim); `supplier-confirm-other-author` claim reworded (N6).

## Controls (test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json, 9)
`claim-waits-for-retired-storage` (B1), `worker-verifies-forged-admission` (B2 A), `stored-evidence-must-reproduce` (B2 B), `inserter-checks-author` (N6), `lapsed-review-leaves-decisions` (N7), `upgrade-inserter-verifier-only` (I1), `downgrade-judged-by-version` (M2), `failed-staging-retires-storage` and `transient-staging-bounded` (M3).

## Gates
GATES_PENDING

## Test it yourself
1. Sandbox PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-review-recovery.test.ts` (about 6 min): a worker killed for real and recovered, a forged admission refused, the worker's own accepted, a lapsed review sent again, the status sentences, the installer probe.
2. `… test/postgres/staff-second-approver.test.ts`: an upgrade staged in pilot with the runtime login unable to insert, approved by the second approver, live; the older worker refuses the downgrade and Customize shows it.
3. `… test/postgres/staff-approver-raise.test.ts`: a refused staging shown, retried by itself after 30 minutes, a recurring timeout bounded, no storage left behind.

## Not verified
NOT_VERIFIED_PENDING

```record-claim
RECORD_CLAIM_PENDING
```
