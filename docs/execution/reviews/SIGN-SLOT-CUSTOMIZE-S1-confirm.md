VERDICT: MERGE. F1, F2, F3, N1 and N3 are fixed; no new harm found in the fix diff. Seven nits below, none blocking. M1 and M2 stay merge conditions.

Reviewed: origin/packet/SIGN-SLOT-CUSTOMIZE-S1 at d505330b4 (code 70a9efcb8) against 38fd162ff. Read-only from git archive in /tmp/claude-1000/mythos-work/sign-confirm (base/, tip/); the two trees were compared with diff because `git diff` was blocked in this session. Nothing was run locally. d505330b4 changes only docs/execution/packets/SIGN-SLOT-CUSTOMIZE-S1.md (git log --stat).
CI checked with gh: 47714085867 full CI success at 70a9efcb8. 47711897461 (at 77dae7dcc) concluded FAILURE as a run: staff-activation, nothing-to-save, amend-title-locale, words-kept, revert-unguarded succeeded; rollback and rollback-r2 failed. 47714083448 re-ran those two at 70a9efcb8, both success. This matches the record.

1. ITEMS

F1 FIXED.
- Recording: apps/api/src/staff-decisions.ts:162-182 reads the preparation's pointer and runs assertDecisionKeepsLineage (live release -> candidate) before createApprovalOnClient, inside the decision transaction, so a refusal rolls the claimed proof back.
- Activating: :211-248 activateDecisionAttempt runs the same check on the approval's own pointer and target, then kernel.activate (:247). runDecisionVerifier (:262) has no other route to the kernel.
- Both call assertActivationLineageKept (customization-service.ts:237-243): open-item roles, then signature lineage. Customize activate calls the same function (:2442).
- All callers of kernel.activate: staff-decisions.ts:247 (guarded); activateWithExactSwapTrigger (composed-application-runtime.ts:2902), reached from boot at :707 (first release, no live), :863 (boot rollback, edge 4, unguarded on purpose), :992 (boot forward, first-party lineage) and from CustomizationService #swap (:2730), reached from activate (:2529, guarded), rollback (:2589, guarded) and recover (:1102, edge 3, unguarded on purpose). No sixth path.
- The check-then-activate gap is safe: one pointer row per tenant and environment, updated in place (0004:1-19), and the approval binds expected_fence, which every swap raises by one. If live moves after the check, the kernel refuses the attempt.
- Control sign-slot-staff-activation: real. Job log of 47711897461: "MUTATION_RED sign-slot-staff-activation 1 killed", "EXPECTED_RED_RESTORED ... 1 passing". The log does not show which error fired under the mutation. By reading: with the guard dropped the stale attempt cannot swap (its fence is behind live), and the test goes red with the declared sentence either way, because it requires a rejection with code CUSTOMIZE_SIGNATURE_SLOT_KEPT. So the control proves the guard is what gives the lineage refusal; it does not prove harm without the guard. The record says this.

F2 FIXED.
- apply.ts:201 and upgrade-replay.ts:534 and :674 pass members.slice(0, memberIndex); apply/document.ts:231 reads the continuation from that list only. These are the only three callers of applyOne (packages, apps, scripts and test searched). A single patch is its own one-member list, so an earlier release is never a continuation.
- Test sign-slot-nothing-to-save replays a two-release chain through applyCustomizationPatches (refused at patchIndex 1) and the same members as one change set (applied, revision 3). Control killed in 47711897461.
- Same revision, different words: not possible through the split. The continuation only skips the "unchanged" refusal; "revision must be higher" (document.ts:217) runs first for every member, and the candidate is still compared with its parent (L1).

F3 FIXED. render.ts:675-684 adds the title and language sentences when they differ. Test and control sign-slot-amend-title-locale.

N1 REAL. sign-slot-words-kept turns L1 off (upgrade-diagnostics.ts, anchor occurs once); the test covers text, title and locale. Killed in 47711897461.
N3 REAL. R1 and R2 have their own messages; sign-slot-rollback-r2 skips only rule L3. Both killed in 47714083448.

2. NEW HARM LOOKED FOR, NOT FOUND

- Legitimate staff approval or activation refused: none found. For the `customize` kind the staff path now runs exactly the two checks Customize activate runs on the same pair. The `release` kind (0092:77; a preparation at the live fence whose target carries no tenant patch and no upgrade, 0055:43-75) also passes through the guard now. Existing tests drive both kinds on the happy path through the changed code and were green in 47714085867: test/helpers/staff-decision-checks.ts:579 (`release`, recorded), :680 (`customize`, recorded) and :739-760 (runDecisionVerifier with an attempt, SWAPPED_VERIFIED). A `release` target that drops a tenant slot or an open-item role from live is now refused; that is the rule, not a regression. A retry of the same attempt, or a re-run after the swap, compares the target with itself and passes.
- Verifier rights: the guard reads active_release_pointers, tenant_releases and app_package_revisions. All three are in the pilot grant list of the production function staff_configure_store_writers (0058:42-58), and the kernel already reads them on that login.
- PG test: it calls that production function and opens a pool as north_star_activation_verifier. It adds no grant of its own and no production code changed for it. The grant set is applied last, in the test's own throwaway container (test/helpers/postgres.ts:85).
- A release published under the old C7 rule would no longer replay. None can exist (branch unmerged, pre-tenant).

3. NITS

1. staff-decisions.ts:177 (guard when recording) has no refusal test and no control; only :237 is pinned. Existing tests run it on the happy path only, so I found nothing that would go red if it were removed.
2. upgrade-replay.ts:534 and :674 have no test. Without the new argument a step-up change set would be reported as not reproducible during an upgrade; nothing replays one through replayCustomizationPatches.
3. staff-decisions.ts:98 `if (live)` skips the guard when no live release is read. Today approval needs a live release (release-approval-service.ts:259), so it is unreachable; refusing would be safer than skipping.
4. A staff decision can approve a reverse transition (release-approval-service.ts:775-805). The guard then refuses with the publish sentence, not the Roll back one. More important for later: if pilot recovery of a failed activation is ever routed through this verifier, the guard will refuse the revert that edge 3 keeps open on purpose. Not reachable today (applyStaffDecision passes no recoveryOfAttemptId, and Customize recover writes as the runtime role, which a pilot store revokes).
5. `staff-main activate <attempt>` on an old finished attempt, after live has moved to a higher revision, now throws the lineage refusal instead of the kernel's answer. Harmless.
6. The language sentence (render.ts:681) has an assertion but the control mutates only the title line.
7. Record: the "## Controls" heading still says 12 and the fix round says 19, while the evidence file has 30 named entries. Reconcile the count.

4. NOT CHECKED

- Nothing run locally. Kill and restore were read from one job log (staff-activation) and taken from job conclusions for the rest; the actual error text under each mutation was not read.
- Whether the kernel throws or returns a status for a stale-fence attempt (either gives the declared red).
- Whether a pilot store has any working Roll back or recover path at all (pre-existing, outside this diff).
