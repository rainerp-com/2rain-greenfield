# SOLE-OWNER-APPROVAL-1 — A sole owner can approve their own design; every other approval keeps a second person

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
No workflow dispatched (hosted runners scarce): sandbox PostgreSQL 16 is the evidence. Branch `packet/SOLE-OWNER-APPROVAL-1` from `origin/packet/STAFF-APPROVAL-MERGE-1` at `7c49eda02`. Migration `0206_staff_sole_owner_approval` (provisional number; unavoidable: the rule lives in SQL). Tier: Critical (approval authority, migration, release approval). No new permission or grant; stops taken: none.

## Start (what exists, what is missing, the slice)

- Exists: the maker check refuses every author in SQL (0092 `staff_release_target`, fed by 0203 `staff_release_terms`) and in `release-approval-service.ts` (`release maker cannot approve the same release`); the go-live entries refuse a self-approved attempt (`customization-service.ts` `self_approved`, `staff-decisions.ts` discovery); the waiting sentence says "nobody else can approve changes yet" (`customization-service.ts`, `message-catalog.ts`); ADR-0006 states the rule.
- Missing: a person who runs a company alone can never make a design live.
- Slice: one database answer, `north_star_internal.staff_sole_owner(t,e,p,target)`, asked by the `customize` terms reader for the Decisions page, the signing and the verifier, and again by the approval row's trigger; the record on the proof's terms and on `release_approvals.staff_own_approval`; the sentences, the button and the status line; ADR-0006 amendment, operations page, an X30 note.
- Follow-up, listed, not built: platform upgrades for a tenant with one person (still refused: the upgrade is not offered to the owner on Decisions; a direct review answers "nobody may decide about themself"; the owner's only way forward is to name a second full approver, "Name second approver").

## Claims

1. Rule 1: the author of a design (every patch theirs; never an upgrade, a platform release or a company-scoped decision) is offered it on Decisions only when they hold this tenant's owner seat (`staff_has_role(t,e,p,'staff-owner')`) and the registered `customize` authority passes for no other active account of the tenant and environment. Invited-not-enrolled, suspended and removed people do not count; another tenant's or environment's owner never qualifies.
2. Rule 2: the verifier re-reads the terms in the transaction that records the approval, after the shared release-approval authority lock and the policy epoch (an appointment takes the lock exclusively) and with every other account row locked for share; the approval row's trigger asks again. A second approver before the press refuses it plainly (HTTP 409, "someone else can now approve changes, so this change waits for them"); after the press the decision is terminally not applied with that reason and the design waits.
3. Rule 3: no setting, flag or permission; the rule switches back by itself when a second approver exists.
4. Rule 4: platform releases, upgrades, appointing approvers or owners, X30 business approvals, AI employees, workers and API keys are unchanged; an assistant draft counts as the owner's and the review says so (`draftedBy: assistant`).
5. Rule 5: the same review on the exact prepared content, a fresh passkey proof, the plain sentence with a "name a reviewer" link, and the button "Approve my own change".
6. Rule 6: the proof's terms carry `ownApproval` {reason `sole-owner`, approvers 1, draftedBy}; the approval row carries `staff_own_approval` {reason, approvers, draftedBy, author, proof}, set only by `zzz_staff_own_approval`; the author's request history says "Approved by you, its author: ... nobody else checked it". `self_approved` still means what it says; the go-live entries accept it only with that record.
7. Rule 7: while it waits, the author's line says "you can approve this yourself".

## Decisions

- "Own design" = every patch authored by the person: the staff worker, not the author, makes a staff review's release (`created_by`), so the maker is never the owner on this path; a release made by the owner carrying someone else's patch is refused.
- "Could approve" calls `staff_check_kind_authority` with the `customize` registration for each other active account (the exact function deciding approvals), not a copy of its predicate.
- History shown on the author's request line on the drafting screen: the Customize overview is not served in the staff deployment.
- `staff_review_request_status` is re-created (two more columns) with its 0203 grant unchanged; `staff_apply_decision` is 0204's body plus one terminal branch.
- Minimal edits in files other topics own: `release-approval-service.ts` (release activation: the maker check lets a staff own approval reach the trigger, then checks the row), `staff-decisions.ts` (discovery and the approval flag).

## Controls

`SOLE-OWNER-APPROVAL-1.expected-red.json` 7: `sole-owner-seat`, `sole-owner-nobody-else` (rule 1 conditions), `sole-owner-own-patches-only`, `sole-owner-verifier-recheck`, `sole-owner-row-recheck` (rule 2), `sole-owner-recorded-reason` (rule 6), `sole-owner-no-upgrade` (rule 4).

## Gates

GATES-PENDING

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test --test-name-pattern="blank company" test/postgres/staff-sole-owner-approval.test.ts` (about 4 min): a blank company with one person; the owner signs in, creates a location, starts the books, drafts a design on the Builder and sends it; the Builder line says "you can approve this yourself"; on Decisions the review shows the sentence and the link, the owner presses "Approve my own change" with a passkey; the deployed staff worker records it and makes it live; the Builder line then says "Approved by you, its author".
2. `… --test-name-pattern="sole owner may approve" …` (about 4 min): with one enrolled approver the owner is refused; suspended, removed or merely invited approvers do not count; another tenant's owner, an author who is not the owner, someone else's patch and a platform upgrade are refused; the runtime login reaches nothing; a press and an appointment from two sessions serialize both ways; a press overtaken by an appointment is refused for good; two presses record one approval; a replayed proof records nothing.

RECORD-CLAIM
