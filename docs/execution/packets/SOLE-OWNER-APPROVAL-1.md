# SOLE-OWNER-APPROVAL-1 — A sole owner can approve their own design; every other approval keeps a second person

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
No workflow dispatched (hosted runners scarce): sandbox PostgreSQL 16 is the evidence. Branch `packet/SOLE-OWNER-APPROVAL-1` from `origin/packet/STAFF-APPROVAL-MERGE-1` at `7c49eda02`. Migration `0209_staff_sole_owner_approval` (provisional number; unavoidable: the rule lives in SQL). Tier: Critical (approval authority, migration, release approval). No new permission or grant; stops taken: none.

## Start (what exists, what is missing, the slice)

- Exists: the maker check refuses every author in SQL (0092 `staff_release_target`, fed by 0207 `staff_release_terms`) and in `release-approval-service.ts` (`release maker cannot approve the same release`); the go-live entries refuse a self-approved attempt (`customization-service.ts` `self_approved`, `staff-decisions.ts` discovery); the waiting sentence says "nobody else can approve changes yet" (`customization-service.ts`, `message-catalog.ts`); ADR-0006 states the rule.
- Missing: a person who runs a company alone can never make a design live.
- Slice: one database answer, `north_star_internal.staff_sole_owner(t,e,p,target)`, asked by the `customize` terms reader for the Decisions page, the signing and the verifier, and again by the approval row's trigger; the record on the proof's terms and on `release_approvals.staff_own_approval`; the sentences, the button and the status line; ADR-0006 amendment, operations page, an X30 note.
- Follow-up, listed, not built: platform upgrades for a tenant with one person (still refused: the upgrade is not offered to the owner on Decisions; a direct review answers "nobody may decide about themself"; the owner's only way forward is to name a second full approver, "Name second approver").

## Claims

1. Rule 1: the author of a design (every patch theirs; never an upgrade, a platform release or a company-scoped decision) is offered it on Decisions only when they hold this tenant's owner seat (`staff_has_role(t,e,p,'staff-owner')`) and the registered `customize` authority passes for no other active account of the tenant and environment. Invited-not-enrolled, suspended and removed people do not count; another tenant's or environment's owner never qualifies.
2. Rule 2: the verifier re-reads the terms in the transaction that records the approval, after the shared release-approval authority lock and the policy epoch (an appointment takes the lock exclusively) and with every other account row locked for share; the approval row's trigger asks again. A second approver before the press refuses it plainly (HTTP 409, "someone else can now approve changes, so this change waits for them"); after the press the decision is terminally not applied with that reason and the design waits.
3. Rule 3: no setting, flag or permission; the rule switches back by itself when a second approver exists.
4. Rule 4: platform releases, upgrades, appointing approvers or owners, X30 business approvals, AI employees, workers and API keys are unchanged; an assistant draft counts as the owner's and the review says so (`draftedBy: assistant`).
5. Rule 5: the same review on the exact prepared content, a fresh passkey proof, the plain sentence with a "name a reviewer" link, and the button "Approve my own change".
6. Rule 6: the proof's terms carry `ownApproval` {reason `sole-owner`, approvers 1, draftedBy}; the proof's terms and the approval row also carry `departures` (approvers removed, deactivated or sent to recover in the last 30 days, who and when); the approval row carries `staff_own_approval` {reason, approvers, draftedBy, departures, author, proof}, set only by `zzz_staff_own_approval`; the author's request history says "Approved by you, its author: ... nobody else checked it". `self_approved` still means what it says; the go-live entries accept it only with that record.
7. Rule 7: while it waits, the author's line says "you can approve this yourself".

## Decisions

- "Own design" = every patch authored by the person: the staff worker, not the author, makes a staff review's release (`created_by`), so the maker is never the owner on this path; a release made by the owner carrying someone else's patch is refused.
- "Could approve" calls `staff_check_kind_authority` with the `customize` registration for each other active account (the exact function deciding approvals), not a copy of its predicate.
- History shown on the author's request line on the drafting screen: the Customize overview is not served in the staff deployment.
- `staff_review_request_status` is re-created (three more columns) with its 0207 grant unchanged; `staff_apply_decision` is 0208's body plus one terminal branch (numbers after BATCH-248B's renumbering).
- Minimal edits in files other topics own: `release-approval-service.ts` (release activation: the maker check lets a staff own approval reach the trigger, then checks the row), `staff-decisions.ts` (discovery and the approval flag).

## Controls

`SOLE-OWNER-APPROVAL-1.expected-red.json` 11 (four added by the review fixes: `sole-owner-recovery-counts`, `sole-owner-departures-named`, `sole-owner-history-shown`, `publisher-own-approval-record`): `sole-owner-seat`, `sole-owner-nobody-else` (rule 1 conditions), `sole-owner-own-patches-only`, `sole-owner-verifier-recheck`, `sole-owner-row-recheck` (rule 2), `sole-owner-recorded-reason` (rule 6), `sole-owner-no-upgrade` (rule 4). r2 B1 (fixed in BATCH-248B): `author-reviews-own-design` and `role-self-approval-accepted` now remove only the two refusals, so the sole-owner grant stays and the labelled rejection is the first failure.

## Gates

Sandbox PostgreSQL 16, Node 22.23.5 (the image's; the 22.22.2 pin was not available, so byte-for-byte digest tests were not run on it). On the final merged tree: typecheck (tsc, 5120 MB) exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4396 entries, 387 manifests); `check:schema` PASS (206 applied, 206 verified) against a local regeneration; unit sole-owner-sentences + customize-screen 17/17.
- PostgreSQL, final tree: staff-sole-owner-approval 2/2 (272 s), staff-owner-activation 1/1. Earlier on this branch (after the first base merge): staff-review-requests 1/1, staff-approver-raise 1/1, staff-published-assignment 3/3, staff-owner-activation-recovery 1/1, staff-second-approver 1/1, staff-owner-seat-journey 1/1, staff-decision-registry 11/11, release-approval 19/19.
- Expected-red: the seven entries above run red as declared and restored (7/7); OWNER-ACTIVATION-1/2 self-approval controls re-pointed to the live text (validated, not re-run here). The three later entries (`recovery-counts`, `departures-named`, `history-shown`) came with review fixes from another session and were not run by this lane.
- Pre-existing, not this packet: `expected-red-live-target` flags STAFF-APPROVAL-MERGE-1's `upgrade-inserter-verifier-only` as unclassified on the base branch too.
- Not verified here: full CI (no dispatch), the rest of the PostgreSQL and architecture suites, Node 22.22.2.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test --test-name-pattern="blank company" test/postgres/staff-sole-owner-approval.test.ts` (about 4 min): a blank company with one person; the owner signs in, creates a location, starts the books, drafts a design on the Builder and sends it; the Builder line says "you can approve this yourself"; on Decisions the review shows the sentence and the link, the owner presses "Approve my own change" with a passkey; the deployed staff worker records it and makes it live; the Builder line then says "Approved by you, its author".
2. `… --test-name-pattern="sole owner may approve" …` (about 4 min): with one enrolled approver the owner is refused; suspended, removed or merely invited approvers do not count; another tenant's owner, an author who is not the owner, someone else's patch and a platform upgrade are refused; the runtime login reaches nothing; a press and an appointment from two sessions serialize both ways; a press overtaken by an appointment is refused for good; two presses record one approval; a replayed proof records nothing.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SOLE-OWNER-APPROVAL-1","base":"c8f2384348f7c5b8fbbafef4beb1b553d88dec61","head":"5bf6eae413038c70b7ad2bd3f48fb5aabd29acc9","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-identity-http.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","db/migrations/0209_staff_sole_owner_approval.sql","db/schema.snapshot.json","docs/decisions/ADR-0006-human-controlled-release-activation.md","docs/design-notes/X30-APPROVAL-BLOCK.md","docs/execution/packets/SOLE-OWNER-APPROVAL-1.md","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/release-approval-service.ts","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/evidence/OWNER-ACTIVATION-2.expected-red.json","test/evidence/OWNER-JOURNEYS-2.expected-red.json","test/evidence/OWNER-SEAT-2.expected-red.json","test/evidence/OWNER-SEAT-3.expected-red.json","test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json","test/evidence/SOLE-OWNER-APPROVAL-1.expected-red.json","test/evidence/X42-S0.expected-red.json","test/evidence/X42-S2.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-other-approver.ts","test/postgres/staff-owner-activation.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-review-requests.test.ts","test/postgres/staff-sole-owner-approval.test.ts","test/unit/customize-screen.test.ts","test/unit/sole-owner-sentences.test.ts"],"symbols":[]}
```
