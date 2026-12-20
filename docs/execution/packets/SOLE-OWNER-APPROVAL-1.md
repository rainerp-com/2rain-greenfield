# SOLE-OWNER-APPROVAL-1 — A sole owner can approve their own design; every other approval keeps a second person

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
No workflow dispatched (hosted runners scarce): sandbox PostgreSQL 16 is the evidence. Branch `packet/SOLE-OWNER-APPROVAL-1`, merged with `origin/packet/STAFF-APPROVAL-MERGE-1` up to `0f392b87c` by meaning (M2). Migration `0206_staff_sole_owner_approval` (next free after that branch's 0205; provisional; unavoidable: the rule lives in SQL). Tier: Critical (approval authority, migration, release approval). No new permission or grant; stops taken: none.

## Start (what exists, what is missing, the slice)

- Exists: the maker check refuses every author in SQL (0092 `staff_release_target`, fed by 0204 `staff_release_terms`) and in `release-approval-service.ts`; the go-live entries refuse a self-approved attempt; ADR-0006 states the rule. Missing: a person who runs a company alone can never make a design live.
- Slice: one database answer, `north_star_internal.staff_sole_owner(t,e,p,target)`, asked by the `customize` terms reader (Decisions page, signing, verifier) and again by the approval row's trigger; the record on the proof's terms and on `release_approvals.staff_own_approval`; sentences, button, status line; ADR-0006 amendment, operations page, an X30 note.
- Follow-up, not built: platform upgrades for a tenant with one person (still refused; the owner's only way forward is to name a second full approver).

## Claims

1. Rule 1: the author of a design (every patch theirs; never an upgrade, a platform release or a company-scoped decision) is offered it only when they hold this tenant's owner seat and the registered `customize` authority passes for no other person of the tenant and environment who is active or re-enrolling a lost passkey. Invited-never-enrolled, suspended and removed people do not count.
2. Rule 2: the verifier re-reads the terms in the approving transaction under the approver lock and the policy epoch, with every other account row share-locked; the row trigger asks again. A second approver before the press refuses it (HTTP 409); after it, the decision is terminally not applied and the design waits.
3. Rules 3-5, 7: no setting or flag; nothing else loosens (assistant drafts count as the owner's, and the review says so); the same review, fresh passkey, the plain sentence with the link, "Approve my own change"; "you can approve this yourself" while waiting.
4. Rule 6: `ownApproval` on the signed terms and `staff_own_approval` on the row {reason, approvers 1, draftedBy, departures, author, proof}, set only by `zzz_staff_own_approval`; the go-live entries accept `self_approved` only with that record.

## Review items -> what changed

- B1: six manifests re-pointed to 0206 (OWNER-ACTIVATION-1 `author-reviews-own-design`, OWNER-JOURNEYS-2, OWNER-SEAT-3 x2, X42-S0, X42-S2); OWNER-SEAT-2 rewritten on 0206 (author check exempted for an appointed approver); ROLE-PUBLISH-SIGNED-1 and `author-reviews-own-design` now drop both refusals and keep the sole-owner path (the old mutation also removed "alone: offered"); OWNER-JOURNEYS-2 lets any author review their own design (`IF granted IS NOT NULL` -> `IF true`); OWNER-ACTIVATION-1/2 TypeScript entries on the new text. `expected-red-live-target.test.ts` 13/13.
- M3: new `publisher-own-approval-record` (the publisher's `staff_own_approval IS NOT NULL` -> `true`; the forged author-approved row then goes live). No control on the discovery arm (inert, as the review says).
- M2: merged by meaning: 0206 re-creates `staff_review_request_status` from 0204's body (`UNATTENDED` arm and `refusal_detail` kept), `staffReviewRequestSentence` keeps both sides, `staff_apply_decision` is 0205's body plus one branch; shard `postgres-160`; lands after STAFF-APPROVAL-MERGE-1, never before.
- Ruling 3: `staff_design_approver_rows` counts a pending account with an open recovery invitation or an earlier credential; the refusal carries a HINT and the author's line says: "<name> is re-enrolling a lost passkey and still counts ... Wait until they have enrolled again ..., or remove them as an approver on Decisions." Test step 10b; control `sole-owner-recovery-counts`.
- Ruling 4 (M1): no wait, no block. `staff_approver_departures(t,e,p)` (the one place; `staff_departure_window()` = 30 days; the ADR says where a wait would go) lists each removal as approver, removal as design reviewer, deactivation and recovery of a person who could approve, with who and when (UTC); on `ownApproval`, `staff_own_approval` and the Decisions review. Test: each of the four ways, and older than 30 days not named; control `sole-owner-departures-named`. The company-role `revoke` cannot remove an all-companies membership (company required), so it is not a way.
- Ruling 5 (L5): every drafting screen (Customize in the staff deployment) lists "Changes approved by their own author" for everyone who opens it; the Customize overview marks the row. Test in the blank-company journey and a unit test; control `sole-owner-history-shown`.
- Ruling 6 / L4: ADR-0006 says the rule is not asked again at go-live and why, and that there is no wait. L1: the predicate is written closed (`(...) IS NOT TRUE`). L2: only `decision authority refused` means "cannot approve"; anything else is raised. L6: a mixed batch reads "Approve, including my own change". L7: the runtime insert must be `permission denied`. L8: "Invite the person on Staff first, then name them a reviewer here on Decisions." L10: no placeholders left.
- Listed, not done: L3 (opposite lock orders with deactivate/recover can deadlock and fail closed; the drafting status read takes the same locks; a non-locking status read is a follow-up); L9 (no HTTP-level test of the 409 press answer).

## Controls

`SOLE-OWNER-APPROVAL-1.expected-red.json` 11: `sole-owner-seat`, `sole-owner-nobody-else`, `sole-owner-own-patches-only`, `sole-owner-verifier-recheck`, `sole-owner-row-recheck`, `sole-owner-recorded-reason`, `sole-owner-no-upgrade`, `sole-owner-recovery-counts`, `sole-owner-departures-named`, `sole-owner-history-shown`, `publisher-own-approval-record`.

## Gates

Sandbox PostgreSQL 16, Node 22.23.5 (the 22.22.2 pin was not available). Final tree: typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (4396 entries); `check:schema` PASS (206/206) after regenerating the snapshot; `expected-red-live-target` 13/13; unit sole-owner-sentences + customize-screen 17/17.
- PostgreSQL on the merged head `4d29d83fa`: staff-sole-owner-approval 2/2, staff-owner-activation 1/1, staff-review-requests 1/1, staff-published-assignment 3/3. Green as control baselines on this round: staff-second-approver (whole file), staff-owner-activation-recovery, staff-approver-raise, staff-decision-registry, staff-company-memberships.
- Expected-red, run red and restored: own 11/11; B1 9/10 (all but `purchase-author-reviews-own-design`).
- `from-blank-purchase` fails at the reviewer's `/choices` (HTTP 403) after the owner's self-review probe passes; `12c246ba3` (STAFF-APPROVAL-MERGE-1 without this packet) fails the same way, so it predates this packet. Likely cause, not verified: the identity host's per-source limit (`spend('source', ..., 30)`) in a long journey. So `purchase-author-reviews-own-design` was not run (its suite is red on the base). `learn-tour` "every button ... anchored" fails on `12c246ba3` too (the Withdraw button).
- Not verified: full CI, the remaining PostgreSQL and architecture suites, Node 22.22.2.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test --test-name-pattern="blank company" test/postgres/staff-sole-owner-approval.test.ts` (about 3 min): one person drafts, sends, reviews on Decisions (sentence, link, invite hint), presses "Approve my own change"; the worker makes it live; the Builder says "Approved by you, its author" and lists it under "Changes approved by their own author".
2. `... --test-name-pattern="sole owner may approve" ...` (about 3 min): an enrolled approver blocks; suspended, removed or invited do not; someone re-enrolling a passkey does; removals, deactivations and recoveries are named; other tenants, non-owners, foreign patches, upgrades and the runtime login are refused; presses and appointments serialize; one approval recorded.

## Decisions

- "Own design" = every patch authored by the person; "could approve" = the registered authority itself, not a copy.
- A person in recovery counts (owner question 2, safe default); departures list every event in 30 days, not one per person, so a recovery later followed by a removal shows both.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SOLE-OWNER-APPROVAL-1","base":"0f392b87cf50aef4d52ef513ac39d2e4a84b3cc8","head":"60cd6e5155d272482498ad1bf77998069191cb78","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-identity-http.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/message-catalog.ts","apps/web/src/surface-runtime.ts","db/migrations/0206_staff_sole_owner_approval.sql","db/schema.snapshot.json","docs/decisions/ADR-0006-human-controlled-release-activation.md","docs/design-notes/X30-APPROVAL-BLOCK.md","docs/execution/packets/SOLE-OWNER-APPROVAL-1.md","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/release-approval-service.ts","packages/postgres-provider/src/staff-field-preview.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/evidence/OWNER-ACTIVATION-2.expected-red.json","test/evidence/OWNER-JOURNEYS-2.expected-red.json","test/evidence/OWNER-SEAT-2.expected-red.json","test/evidence/OWNER-SEAT-3.expected-red.json","test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json","test/evidence/SOLE-OWNER-APPROVAL-1.expected-red.json","test/evidence/X42-S0.expected-red.json","test/evidence/X42-S2.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-other-approver.ts","test/postgres/staff-owner-activation.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-review-requests.test.ts","test/postgres/staff-sole-owner-approval.test.ts","test/unit/customize-screen.test.ts","test/unit/sole-owner-sentences.test.ts"],"symbols":[]}
```
