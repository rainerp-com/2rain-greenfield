You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/OWNER-APPROVER-1 (git switch packet/OWNER-APPROVER-1; tip 5f530a6eb or later), and FIRST merge origin/packet/BATCH-250 into it (it holds main with batch 249, 250A, 250B, FIELD-ID-CHOICE-1, TIME-ZONE-DATA-1), following the joining section of the review below; push that join as its own commit. If packet/BATCH-250 moves later, merge it again once before your final gates. Never push to packet/BATCH-250. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: OWNER-APPROVER-1, fix round 1. Permissions: Critical. The review below (REVISE) is binding and written for you. The original brief is lane-briefs/OWNER-APPROVER-1.md on this branch.
RULINGS (orchestrator, taking the review's recommendations):
- R1 (D1): an approval with NO named approver behaves exactly as before this packet: the asker is refused unless requesterMayDecide. The sole-owner exception exists only where an approver is named. Say so in ADR-0006.
- R2 (D6, D5d): where an approver IS named, a person who holds the OWNER SEAT and the Approve right for that record's company, but is outside the named role, may decide only when no other person holds that Approve right by any route. Count other people as 0209 does (active or re-enrolling staff accounts; never AI employees or automation principals). As soon as one other person holds the right, the asker is refused, owner or not, and the page names who can decide. This widens nothing else: no new permission or grant. Record the ruling in ADR-0006 with its date (2026-12-21).
- R3 (D6): every sole-owner decision stores on its audit row who lost the right in the last 30 days, and the record's history says "Approved by the person who asked; nobody else checked it", naming those departures.
DO: the join; D1 to D6 with the tests and controls named; re-point the twelve older controls and run each red then restored; run test/architecture/expected-red-live-target.test.ts; the missing coverage under "The packet's four controls" (change path, consume after leaving the role, another company, an AI employee); the low lines, each fixed or answered in one line. Tests must build memberships in the product's shape (company set, through the staff assignment path), not with a NULL company.
NOT here (next packet): the Customize form for approvals and the owner journey by clicks. Do not retire G11: put its row back in combined-business-gaps.ts with the narrower true line.
Migration: one file only, the next free number after the join (0219), provisional. Record: a short "Fix round 1" section, within 80 lines.

===== REVIEW OWNER-APPROVER-1 =====
VERDICT: REVISE 5f530a6eb9c79bd3d30c3900adb4a29854cf3f88

Independent Critical review, read-only, 2026-12-21. Code judged at c1d267273; 5f530a6eb (arp only, not yet on origin) adds only the record.
Nothing was run: every finding is from reading the code. "SQL" = `db/migrations/0215_named_approver.sql`.

What holds: a person outside the named role cannot decide. Decide, apply, review, consume and the worklist all ask
`move_approval_named`, with the approver taken from the caller's pinned release. The defects are in the sole-owner exception,
in what people are shown, and in requests nobody can decide.

## Silent defects (medium or higher): fix each, with a test

### D1 (high). Approvals with NO named approver now let the owner approve their own request
SQL 146-168 (`move_approval_qualifies`), called at 230 and 278. The sole-owner branch does not look at `p_role`, so it also runs when no approver is named.
- Before: 0119 answered `selfRefused` to every asker unless `requesterMayDecide`.
- Scenario: an existing purchase-order approval, no approver named, `requesterMayDecide` false. The owner asks. Nobody else holds the Approve right (the owner seat, 0192, holds every right). The owner approves their own request: `decided`, recorded `sole-owner`. Yesterday it was refused.
- It contradicts claim 5 ("No approver named: behaviour and bytes as before"), ADR-0006's 2026-12-20 amendment (docs/decisions/ADR-0006, line 112: business approvals inside the application (X30) are "Unchanged") and 0209 line 25.
- For a one-person business this is the only path that reaches the exception: see D5(d).
Fix: return `'sole-owner'` only when `p_role IS NOT NULL`; with no role the asker gets `selfRefused`. Amend ADR-0006 to say a business approval with a NAMED approver has the exception. If the orchestrator wants it for every X30 approval, that is a ruling: write it in the ADR, correct claim 5, and test it.
Test and control: unnamed approval, sole owner asks and decides -> `selfRefused`; the control removes the `p_role` condition.

### D2 (high). Changing who approves is shown to the design reviewer as "No change a person would see."
`packages/customization/src/render.ts` has no sentence for an approval or its approver. An approver-only change touches one existing transition (or `changeApproval`), produces no line, and falls to line 2142.
- Scenario: a designer publishes `requireApproval` with `approver: quote-lead` in place of `quote-desk`. The reviewer reads "No change a person would see." and approves. Who can approve every quote has changed, and the signed rendered diff says nothing did.
- Putting an approval on or taking it off had no sentence before this packet either; this packet makes it a change of named authority.
Fix: in `renderReleaseDiff`, compare approvals on transitions and on `changeApproval`. Say it for approval added, removed, approver named, changed, removed, and requester-may-decide, e.g. `Quote "Approve": decided by the staff role "Quote lead" (was "Quote desk").` Also give `requireApproval` the `permission` effect in `change-member.ts` (it is LIFECYCLE only).
Test: the text for each case; assert it never equals the "No change" line. Control: drop the approver sentence.

### D3 (medium). The storage rule against self-approval no longer refuses anything unless `decided_as` is filled
SQL 46-47: `CHECK (requester_may_decide OR decided_by IS DISTINCT FROM requested_by OR decided_as = 'sole-owner')`.
- With `requester_may_decide = false`, decider = asker and `decided_as` NULL, this is `false OR false OR NULL` = NULL, and a CHECK accepts NULL. 0119's version refused that row.
- Scenario: any later function or repair that sets `decided_by` and forgets `decided_as` stores a self-approval. The record claims the CHECK "admits only that". The current functions always fill it, so this is the lost second line of defence.
Fix: `decided_as IS NOT DISTINCT FROM 'sole-owner'`. Also require `decided_as` on every new decision, or state why old rows may lack it.
Test: a direct UPDATE deciding as the asker with `decided_as` NULL is refused with 23514. Control: restore `=`.

### D4 (medium). The record page asks for an approval without saying what is being approved
`apps/web/src/surface-composition.ts` 2356-2361. The row shows only "Action" or "Change" and "Pending", then Approve and Decline. It omits the action's name, the proposed values, the line and who asked. `/?recordApprovals` shows all of these (`surface-runtime.ts` 7480-7562).
- Scenario: a line-price change from 100 to 10 is proposed. The approver opens the record, sees "Change - Pending", presses Approve, and the price is applied unseen. With two waiting requests (Send, Cancel) both rows read "Action".
Fix: reuse the card body of `renderRecordApprovals` (operation label, requested by, reviewed line, input, resolved times) in the rail. No Approve button without it.
Test: a change approval on the page shows field label, proposed value and asker; two waiting moves are told apart.

### D5 (medium). A request nobody can ever decide is accepted, and nothing says so
`namedApprover` (`apply/approval.ts` 69) and `approverOf` (`canonical-model/src/move-approval.ts` 284) check only that the role exists. The asker sees "Pending" for ever. Cases:
 a. The role lacks the "Approve ..." right. Always so when one change puts the approval on AND names an existing listed role, because the right is created by that same change. Also when a later `saveStaffRole` removes the right (0195 strips the holders at go-live).
 b. The record type is shared between companies. Its requests have a NULL company; the product assigns staff roles only per company (0118, `staff_assignment_has_company`), and SQL 139 never matches a company membership to NULL. Naming any approver there blocks the step for ever. Both PostgreSQL tests hide this: they insert memberships with `legal_entity_id` NULL, which the staff assignment path cannot create.
 c. The role has no holder in the record's company.
 d. A one-person business: nobody can assign a role to themself (0118 line 70, `p = ids[1]`), so an owner who works alone can never be in the named role and gets `notDecidable`. The exception for a named approver is reachable only when someone else, who may manage staff, once put the owner in the role (as in D6).
 e. Who counts as "someone else": any live membership (SQL 160-166 look at no account). Deactivated people do not count (0047 revokes their memberships). Invited people who never enrolled cannot hold a company role (0118 assigns only active accounts). A person re-enrolling a lost passkey still counts, as in 0209. An AI employee or automation principal holding the role also counts, yet an AI may never decide (0156 `ai_refuse_ai_decider`). Then the owner is told "Another authorized person must decide this request", and there is none.
Fix: refuse (a) and (b) at compile, on every release, so a later role change is caught too; name the role and the missing right. Count others as 0209 does (`staff_design_approver_rows`: active or re-enrolling staff accounts), so AI employees and automation principals drop out. For (c) and (d) say it: on the request page, to the asker, "Nobody can approve this now: no one in <company> holds <role>", and as a warning when the approver is named. (d) also needs the ruling in D6.
Test each with memberships made in the product's shape (company set, `staff_company_assignment`).

### D6 (medium, needs one orchestrator ruling). "Nobody else can approve" counts only the named role, so it can be made true on purpose
SQL 160-166 count others with `move_approval_named`. People who hold the same Approve right through another role are ignored, and nothing records who was just removed.
- Scenario: the owner and Ana are both in "Quote lead". The owner asks, removes Ana from the role, approves alone, and gives it back. The row says `sole-owner`. The packet's own test passes in this state while the outsider and the "Quote desk" manager still hold the Approve right.
- ADR-0006 allows removal without a wait, but there the approval names every departure of the last 30 days and the page says "Nobody else has checked it". Here neither happens, and no page shows `decided_as` or the audit table.
Fix (recommended): count others with `move_approval_holds` (any route, people only). Store recent departures on the audit row. Show "Approved by the person who asked; nobody else checked it" in the record's history.
Ruling to ask for: may an owner seat holding the Approve right, but outside the named role, decide when no other person holds the right at all? Recommended yes; otherwise D5(d) stays stuck. Do not widen this without the ruling.

## Blocks landing, but loudly
- **Twelve existing controls now mutate dead SQL.** 0215 drops or replaces the 0119/0120 functions they edit, and their manifests were not changed. `test/architecture/expected-red-live-target.test.ts` should refuse them; the record does not list that test as run.
  - `X30-APPROVAL-BLOCK`: consume-company, consume-image, consume-operation, consume-decider-authority, consume-reviewed-arguments, adr-consume-transition, apply-stale-change, self-approval, company-history.
  - `X42-S2`: decide-authority, decide-policy-hold. `APPROVAL-COMPOSES-1`: revoked-approver.
  - Point each at the new migration and run it red. Five need a new `original` (text absent from 0215): consume-operation, consume-decider-authority, self-approval, decide-authority, revoked-approver.

## The packet's four controls
All four remove the protection they name. Not covered: applying a proposed CHANGE (`move_approval_apply_change` has no test with a named approver); consuming an approval after its decider left the role; another company; an AI employee; D1 and D3. Add at least the change path, consume-after-leaving, and D1/D3.

## Low, one line each
- `surface-composition.ts` 1024 hides the form from the asker, so a sole owner, or an asker with `requesterMayDecide`, gets no button on the record page; only `/?recordApprovals` offers it.
- `surface-composition.ts` 1019 `.catch(() => [])` turns a failed read into "you may not decide"; say it failed.
- The audit trigger is AFTER UPDATE only and the table does not refuse TRUNCATE (0195's audit table does); "no path can decide unrecorded" is too strong.
- No product page or function reads the audit table.
- An approver of a proposed change also needs that record type's change right, since it is applied as them; the drafter guidance does not say so.
- I found no list of the application's role keys given to the AI drafter; it has to guess `roleKey`.
- Naming the approver already named is accepted as a change that does nothing.

## Checked and sound
- Another company: `move_approval_named` keeps 0119's company test, so a role held in company B never decides a company A record.
- Grants: EXECUTE on the five replaced functions goes to `north_star_runtime` and `north_star_module_runtime` only, as 0119. Every new function is revoked from PUBLIC, with `search_path = pg_catalog, pg_temp`; helpers are ungranted. The worklist keeps its signature and grant.
- Two deciders at once: row lock, then `alreadyDecided`. A role change waits on the policy epoch.
- An amount changed after asking: the record image differs, so approve is `stale` and consume refuses.
- Import, API, AI and workflow moves still pass the one consume call and the state-writer guard. An AI cannot decide.
- An older request after the approver changed: only the approver named now, and only to decline. A removed role that is still named is refused at compile.
- One schema (`ApprovalApproverSchema`) serves Customize and the AI drafter. No industry words in runtime code. With no approver the catalog bytes are unchanged; the behaviour is not (D1).

## G11 is not closed: still missing before an owner can do this by clicking
1. A form in Customize to put an approval on and name the approver (the record says there is none).
2. Assigning the role on the staff page as part of the journey; both tests insert the membership row directly.
3. The asker pressing the button on the record page; both tests call the gateway.
4. A signed-in owner and approver; both tests use demo actors.
5. Naming a person directly: only "a role given to one person" works.
The brief allowed no demo or fixture actor. Put the G11 row back in `combined-business-gaps.ts` with a narrower line, or prove the journey by clicks.

## Joining onto packet/BATCH-250 (read at eab3c87c6)
- Commit 5f530a6eb (the final record) is on `arp` only; `origin` is still at c1d267273. Push it to `origin` first, or the join takes the record with empty gates.
- 0215-0218 are taken there: this becomes 0219 or later. Update `file` in the four controls, the re-pointed twelve, the record and the schema snapshot.
- Shards 171 and 172 are taken by BATCH-250 files; re-tag `named-approver` and `linked-step`. Recompute `CLASSIFIED` (1502 there), do not add by hand.
- 250A refuses Approve to anyone who may not read the record (`readRequired`, `readUnavailable`). A role holding only the Approve right, as in both tests, can then never approve. 250A's own check when a role is drafted (`missingReadBack`) does not catch it, because the Approve right belongs to no operation. The D5 check must also require the record type's view right. The record-page form must honour `valuesHidden` as `renderRecordApprovals` does there, or it offers a button that is always refused.
- 0216/0217 "given by name only": a role with all permissions does not get, and at go-live loses, the rights of a marked type. The D5 check must use `permission-by-name.ts`, not assume "all" includes the Approve right.
- `move-approval-service.ts` changes on both sides in `worklist`: keep `approver_role` in the bindings AND 250A's read check.
- BATCH-250 also edits `X42-S2.expected-red.json`; re-point its two controls after the join, on the merged file.
- BATCH-250 changes `customization-service.ts` around drafting and going live (a save during a switch is refused); re-run both PostgreSQL tests there, since they publish back to back.
- 250B's `test/helpers/owner-clicks*.ts` and `owner-clicks-second-approver.test.ts` drive a real signed-in owner and second person: use them for the G11 click proof.
- `render.ts` and the new `change-title.ts` (250) must both speak of approvers, or the Decisions list hides what D2 fixes.
- 250 enforces unique reader rungs. This packet takes none; an older reader refuses the new key loudly. Confirm that is wanted.
- TIME-ZONE-DATA-1 changes the expected instant in the X30 calendar case, probably the lane's two "pre-existing" x30 failures. Expect 30/30 after the join; do not wave them through.
- `patch.ts`, `schemas.ts`, `ai-draft-kinds.ts` and `semantic-operation-gateway.ts` change on both sides (250A's `byNameOnly`); keep both, then `regen-shared --after-merge`. FIELD-ID-CHOICE-1 shares no approval file.

## On the framing
The brief points at people slipping past the named approver. I found no such path. It did not point at the two worst findings: the unnamed approvals (D1, reached from its last clause) and the reviewer's text (D2).
