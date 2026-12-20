# OWNER-SEAT-3 — An owner really gets a platform upgrade approved and live with no operator

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
No workflow dispatched (repository moved; runners scarce): sandbox PostgreSQL 16 is the evidence. Branch `packet/OWNER-SEAT-3` from `packet/OWNER-SEAT-2` at `6571e075e`. Migration `0201_staff_approver_raise` (provisional number); PostgreSQL shard `postgres-140` (provisional). Tier: Critical (approval authority). No new permission, grant or login; stops taken: none.

## Start (what exists, what is missing, the slice)

- Exists: OWNER-SEAT-2's `approver` decision kind (0200: authority, terms reader, consume) writing release approver eligibility; the approver policy trigger (0005 `assign_release_approver_policy_version`) that refuses an unchanged event; the verifier (`staff_apply_decision`, 0118) whose refusal rolls back and retries until the proof expires; `prepareUpgradeReview` (customization-service.ts) called only by a test; the registry's `choices_reader` mechanism (0092) and the staff worker pass (staff-decisions.ts `runStaffWorkerPass`).
- Missing: (1) `approver appoint` over a design reviewer writes eligible=true over true: the trigger refuses it, the owner saw "Confirmed" and nothing happened; (2) nothing stages a drafted upgrade; (3) the approver is named by pasting an id; (4) the terms omit scope, voiding and the all-companies role.
- Slice: one trigger clause, a terminal `not-applied` receipt for owner-seat decisions, a choices reader for `approver`, fuller terms (all 0201); `stageDraftedUpgrades` on the publishing service, called by each staff worker pass, idempotent per upgrade, pointer and fence; the screen shows "Not applied, because …".
- Follow-ups: list current approvers for `remove` (choices give one outcome per kind; remove still takes the id); terminal refusal receipts for the other decision kinds (they keep their contract: retried until expiry, then the screen says "Not applied, because the confirmation expired"); a staged upgrade the worker re-stages after a refused check repeats the check each pass.

## Claims

1. Raising a design reviewer to full approver takes effect as its own eligibility event (id = the owner's `approver appoint` proof, policy version bumped). The trigger admits exactly that unchanged event: eligible=true over a design-review-only eligibility, authority an `approver appoint` proof of this tenant naming that person; any other unchanged event is still refused (direct probe in the test). Lowering a full approver to design reviewer is refused before signing (remove first).
2. A `reviewer`/`approver` decision the verifier refuses (terms changed, target unavailable, authority lost, trigger refusal) is a terminal receipt `not-applied` with its reason; the verifier reports `refused`, never retries it, and the decisions screen reads "Not applied, because …" (Find receipt, prefilled with the reference; also re-checked 35 s and 95 s after confirming).
3. A drafted platform upgrade is staged by the staff worker of the release it targets (`runStaffWorkerPass` → `stageDraftedUpgrades` → `prepareUpgradeReview`) on the worker's existing logins and service identity; a worker of another release stages nothing; a second pass returns the same preparation (same upgrade, pointer, fence). Both branches run: storage-changing (new journey: the release adds a field; a storage generation is prepared) and no-storage (OWNER-SEAT-2's test, now staged by the worker).
4. The approver is picked from a list on the decisions screen: active people of the tenant and environment, never the owner, an automation or an AI employee, with name, sign-in name (the passkey's user name, which is the display name) and what they are now; another tenant's list never shows them.
5. The terms say: the appointment counts in every company and environment of the account; it unlocks releases, upgrades, designs, workflow approval steps (with that step's permission) and workflow retry or cancel, only for another person's work; naming or removing any approver or design reviewer voids approvals stored but not yet live; they decide only while they hold a staff role for all companies (and whether they hold one now).
6. Kept: the maker check (the owner is never offered the upgrade replaying their patch, list and terms); no self-appointment; no cross-tenant reach; removal applied by the worker's next pass before activation, and the removed approver's stored approval never goes live (REFUSED); re-appointed, they approve again and it goes live.

## Decisions

- Trigger widened by one clause rather than writing remove-then-appoint (two events would read as a removal in the audit trail).
- Terminal refusal only for `reviewer`/`approver`; other kinds keep their tested contract (staff-decision-registry expects raises).
- The receipt reader returns a `not-applied` reason even if the owner has since lost the authority (their own proof only).
- Staging runs after activations in the pass and never blocks decisions or activations; staging is not held by STAFF_WORKER_UPGRADES=hold (it only stages a decision).
- Shard 140: no existing shard had 330 s free under the 480 s budget; `ci.yml` matrix and step, the producer and `package.json` scripts got one line each (minimal edit in `.github/`, Critical read owed).
- Removal is enforced by four redundant kernel checks (eligibility at swap, the policy-version pre-check, both again in the pointer CAS), so no single kernel mutation can red; the control mutates the removal decision instead and is observed at activation.
- Re-pointed to 0201's live definitions (same mutation): OWNER-SEAT-2 `second-approver-company-boundary`, X42-S0 `staff-registry-consume-kind`, X42-S2 `x42-s2-post-lock-expiry` and `x42-s2-stale-receipt` (original/replacement now carry the `reason` key).
- From-blank debts: none listed to retire. OWNER-SEAT-2's own `prepareUpgradeReview` call was an unlisted service step; it is closed: the new journey drives drafted → staged → approved → live through the release boot, worker passes and the decisions screen, with no service call in its body. OWNER-SEAT-2's record (claim 4, two decision lines) and ADR-0081 (amendment 2026-12-20) corrected.

## Controls

`OWNER-SEAT-3.expected-red.json` 4: `approver-raise-takes-effect` (0201: trigger clause removed → the raise is refused), `refused-decision-shown-not-applied` (0201: digest refusal not recorded → screen says awaiting), `upgrade-staged-once` (customization-service.ts: existing preparation ignored → two decisions), `removed-approver-stored-approval` (0200: removal writes eligible=true → the stored approval goes live).

## Gates

RESULTS_PLACEHOLDER

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-approver-raise.test.ts` (about 5 min): the owner names a design reviewer, opens Review a decision → Find pending decisions, picks "approver · Raised person · sign-in name Raised person · now design reviewer", reads the terms (every company and environment, voided approvals, all-companies role) and confirms: they are now a full approver. Two decisions about the same person, the second goes "Not applied, because the terms changed after you reviewed them". A new platform release boots; its worker stages the upgrade once; the raised approver approves it; the owner removes them and the next worker pass refuses it; named again, they approve and it goes live.
2. `… test/postgres/staff-second-approver.test.ts`: OWNER-SEAT-2's journey, now staged by the worker (no-storage branch).
