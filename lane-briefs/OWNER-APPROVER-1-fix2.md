You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/OWNER-APPROVER-1 (git switch packet/OWNER-APPROVER-1; tip dbe3f38a0 or later: the previous lane may still push record or control commits; merge them, never overwrite them). packet/BATCH-250 is already merged in; merge nothing else. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: OWNER-APPROVER-1, fix round 2. Approval authority: Critical. The round 2 review below (REVISE at 8914ddf65) is binding; everything it calls closed stays closed. The rulings R1-R3 still bind (lane-briefs/OWNER-APPROVER-1-fix.md). Keep this round SMALL; no right is widened: who may decide does not change, only what is listed, offered and said.
1. B1 as "Fix" says: the work list tests the viewer's basis, not who asked; it also says whether an approved move still stands; the record page then says the approval no longer counts and why in plain words, and offers "Replace approval" only to a viewer who may decide it now. An approval that still stands never shows a form. With no named approver, everything stays exactly as before (prove it with a test). Test: owner asks, Mo approves, Mo leaves, the owner replaces it through the page, the move runs, the audit holds two rows and names Mo. One expected-red control restoring the old predicate.
2. B2 as "Fix" says: three cases, three true sentences; the present sentence only when it is true. RULED: a person holding the owner seat sees a waiting request that nobody can decide, on the record page and in the worklist, without a form, with the sentence saying what to change, and only if they may read the record (values stay hidden otherwise, as today). Test both scenarios through the staff-assignment path.
3. Cheap notes only: if holders outside the named role lose the record's approval HISTORY that they could read before a role was named, give back reading (not deciding) when it is one predicate; otherwise list it. "By whom" empty for departures caused by a published role change: say "by a published change" if the fact is at hand, else list it. N1 sentence. Fill the record's Gates section with what really ran.
CONTROLS: do NOT run the whole manifest in the sandbox (14 minutes each). Run only the control you add and any whose anchor text you changed; list ALL control names of the packet in the final message and the record: the orchestrator runs them on GitHub. PostgreSQL files: named-approver, x30-approval-block, combined-business-rental, by-name-narrows-holders and any you touch, on the final code.
Edit 0219 in place (not landed); no second migration file. Snapshot: regenerate on a C.UTF-8 cluster so that its order matches main's. Record: "Fix round 2", within 80 lines, line 4 `CI tier: pending full`.

===== REVIEW OWNER-APPROVER-1 round 2 =====
Verdict: REVISE

Round 2, read-only, 2026-12-21. Read: `packet/OWNER-APPROVER-1` at 8914ddf655ee (still the branch tip when I finished), against its join base `packet/BATCH-250` 684cb5e83.
`packet/BATCH-250` has since moved to a8842d688; no file overlaps this packet. Nothing was run: every finding is from reading the code.
"SQL" = `db/migrations/0219_named_approver.sql`.

**In one paragraph.** I found no approval that goes through and should be refused, and no leak. D1, D2, D3, D4 and D6 are closed. Two defects remain, both of the opposite kind: a request the rules let someone decide that no page offers (B1), and a request nobody can decide whose page says something untrue about why (B2). Both are small fixes that widen no right.

## Blocking

### B1 (medium). An owner left alone cannot replace an approval that has lapsed; the page still shows "Approved"
Record claim 3 says a sole owner decides once no other person holds the right. That works for a PENDING request only.

Scenario (named approver "Quote desk", held only by Mo):
1. The owner asks. Mo approves. Row: APPROVED.
2. Mo leaves the role or is deactivated. Nobody else holds the Approve right.
3. The owner presses the move. It is refused with MODULE_MOVE_APPROVAL_REQUIRED, correctly: `move_approval_stands` is false.
4. The database would now take the owner's replacement decision (SQL 358-361: APPROVED, no longer standing, basis `sole-owner`). Nothing lets them give it:
   - the work list drops the asker's own APPROVED rows whatever their basis (SQL 560: `a.requester_may_decide OR a.requested_by IS DISTINCT FROM <me>`);
   - `decide` in the gateway finds the request through that same list (`serving-gateways.ts` 476-479), so a direct call also answers `notDecidable`;
   - the record page offers the form only for `PENDING` (`surface-composition.ts` 2352) and says nothing for a lapsed approval (`record-approvals.ts` 108), so it shows a green "Approved".
5. Asking again is refused: "already waiting for a decision or approved" (`move-approval-service.ts` 1014, index `record_move_approvals_live_move`).

The exclusion was right in 0120, where the asker could never decide. This packet added the exception and kept the exclusion.

Way out today, said nowhere: edit the record or add an attachment (new image), or publish any design change, then ask again. So the request is dead rather than the record locked for ever, but no click on the request or its page leads there.

Fix: at SQL 560 test the viewer's basis instead of the asker (`viewer.basis IS DISTINCT FROM 'selfRefused'`, with NULL already dropped at 565). On the record page offer "Replace approval" when an APPROVED move no longer stands and the viewer may decide, and say the approval no longer counts and who can replace it. The page needs a "still stands" value from the work list for that; do not show the form on every APPROVED row.
Test: owner asks, Mo approves, Mo leaves, owner replaces through the page, the move runs, the audit has two rows and names Mo. Control: restore the old predicate.

### B2 (medium). "Nobody can approve this now: no one in <company> holds <role>" is untrue when someone does hold it
D5 is therefore not fully closed; the record promises this sentence or the names of those who can. `nobody` counts people who can DECIDE (SQL 547), but the sentence (`record-approvals.ts` 112) says nobody HOLDS THE ROLE.

Scenario 1, an ordinary two-person business: the owner, and Mo as the only "Quote desk". Mo asks.
- Mo may not decide his own request. The owner is outside the role and Mo holds the right, so under R2 the owner may not either (SQL 273-278 returns NULL).
- Mo reads that no one holds "Quote desk". He holds it.
- The owner sees no request at all: with a NULL basis and not the asker, the row is filtered out (SQL 565). Before an approver was named the owner saw it and could decide it.
- For a proposed change, the one-pending-change rule (`record_move_approvals_pending_change`) then blocks every other proposal on that record, whatever its revision. Nobody can decline it.

Scenario 2: Mo was given "Quote desk" before the owner added the Approve right to it. A widened role reaches a holder only when it is given again (`patch.ts`, `saveStaffRole` comment). If anyone else holds the right by another role, the page again says no one holds "Quote desk", while the staff page shows Mo in it.

The refusal follows R2 and I do not reopen it. A way out exists by clicking (give another person the role; or take the role from Mo, after which the owner decides and Mo is listed as a departure), but the page points at the wrong cause.

Fix: tell the cases apart. "The only person who may approve is the one who asked; give “Quote desk” to someone else." / "<name> holds “Quote desk” but was given it before it could approve; give it to them again." / the present sentence only when it is true. Also show the owner seat a waiting request nobody can decide, without a form.
Test both scenarios through the staff-assignment path.

## Round 1 findings, one by one
- **D1 closed.** SQL 268 returns before any owner branch when no approver is named. Control `unnamed-approver-no-exception`. ADR-0006 amended.
- **D2 closed.** `approvalSentences` in `render.ts` covers put on, taken off, approver, right, states and requester rule; `requireApproval` now has the `permission` effect; Decisions has a title (`change-title.ts` 52). Two roles cannot share a label through Customize, so a change of role always reads as a change. See N1 for one inaccurate sentence.
- **D3 closed.** `IS NOT DISTINCT FROM`; the reason old rows may lack `decided_as` is stated and sound.
- **D4 closed.** One shared body for both pages. No Approve when values are hidden.
- **D5** (a) closed at compile, on every release, for the Approve right, the view and the right to edit, and "all" is read without rights given by name only. (b) closed at compile. (c), (d) partly: B2. (e) closed.
- **D6 closed.** Others are counted by any route, accounts as 0209. Departures are stored by trigger and shown.
- **Twelve older controls: all re-pointed.** I counted each `original` in 0219: exactly one match for every one of the twelve and for the packet's ten SQL controls. The three controls still on 0119 mutate code 0219 does not replace.
- **Low lines.** Form for the asker: closed for waiting requests, open for lapsed ones (B1). Failed read says so: closed (`surface-composition.ts` 1012). Audit on insert and TRUNCATE: closed. History reads the audit table: closed. Edit right in the guidance: closed. Role list to the drafter: closed (N6). Same approver again: refused.

## Attempts to get an approval through (all refused, by reading)
- **Asker, own request:** refused in function and by CHECK unless the sole-owner basis is recorded.
- **Outside the role:** needs the right through a live membership of the named role itself (SQL 120-139).
- **Another company:** company test kept in `move_approval_holds` and `move_approval_named`.
- **AI employee:** NULL basis under a named approver, plus the 0156 trigger. A request made by an AI for a person is stored as that person's (0156), so it counts as their own. The assistant has no path to the decision gateway: only the web page calls it.
- **Workflow:** `move_approval_is_person` refuses an automation principal under a named approver; with none named, as before.
- **Role changed or person deactivated before use:** `move_approval_stands` is asked inside the consuming UPDATE, after the locks.
- **Older pinned release:** the write fence, plus release, fence and active-pointer checks. An old request can only be declined, by the approver named now.
- **Race with giving the right to a second person:** the grant takes the policy epoch FOR UPDATE (0118), decide/apply/consume take it FOR SHARE first, then the account rows, and read again in a new statement. Sound under READ COMMITTED.
- **Direct call:** the functions get the approver from the pinned catalog; the runtime roles have no table access.
- **Changed record or values:** image and argument digests are unchanged from 0119 and still compared.

## SQL
- Every new function is SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, or a plain trigger function with the same path. All are revoked from PUBLIC, and the helpers are granted to nobody. The re-granted functions go to the same roles as 0119/0120.
- The audit table has RLS forced with no policy, no grants, and refuses UPDATE, DELETE and TRUNCATE.
- **Functions also replaced elsewhere: none.** BATCH-250 replaces `staff_selected_grants`, `staff_narrow_role_holders`, `staff_release_terms` and storage functions. BATCH-250C (82566b3d5) replaces staff-review and storage functions. UNIT-STOCK-1 (39dfbc109) replaces booking and inventory functions.

## Permissions given by name only (0216/0217)
- Counting reads real grants, never a role's "all", so it is right in both directions. A person whose "all" role loses the marked Approve right stops counting at go-live and is listed as a departure ("the role was changed to no longer allow it").
- The owner seat keeps every right, so the exception still works.
- Marking the right while the named role is an "all" role is refused at compile.
- A role assigned before the approval existed does not hold the new right until given again, so that person is not "another approver" yet. Correct, but see B2 scenario 2.

## Leaks
None found. Proposed values are stripped unless the viewer may read the record. Staff names go only to people who may see the request. The reviewer's sentence carries role, action and state labels only.

## Non-blocking
- N1. With `requesterMayDecide` and a named approver, the reviewer reads "The person who asked may also decide it" (`render.ts` 2728). SQL allows that only if the asker is in the role or is the sole owner. Reword.
- N2. Once an approver is named, holders of the Approve right outside the role no longer see any approval history on the record, decided ones included (SQL 565 uses the basis as of now). The owner cannot see that Mo approved. Before, every holder could. Consider showing decided rows to any holder of the right.
- N3. Claim 4 says "by whom". For a role narrowed by a published change, `by` and `byName` are NULL (SQL 215), so the history says how and when but not who. Correct the claim or fill it.
- N4. No control covers the compile refusal (claim 6), `move_approval_hold_people`, or `move_approval_is_person`. The account lock has no concurrency test.
- N5. The tests never give a role before it is widened, and never let the named approver be the asker: exactly B2's two cases.
- N6. I found no test asserting that the drafter's prompt lists the staff roles, and a role with many permissions prints them all.
- N7. Record: Gates is still the placeholder "GATES" while line 3 says the gates are green, and the claim block names head c1d267273 and an old file list. Finish before landing.

## Controls and tests
- The eleven controls remove what they name. The added "second subtest" kills are real consequences of the mutations.
- No older test was weakened: the X30 test files are untouched, and `x30-self-approval` gained a kill. `x42-s2-decide-authority` now removes the check in the shared helper, which is broader, not weaker.
- The rental test moved from the service to the page and asserts more. G11 is back with a true, narrower line.
- The form and the drafter use one schema with the same settings. No Customize form exists yet; the record says so. No industry words in runtime code.

## Join notes for batch 251
1. **Three migrations are numbered 0219**: this one, `0219_staff_settle_failed_go_live` (250C), `0219_unit_stock_custody` (UNIT-STOCK-1). No shared function or table, so any order works. If this one moves, change `file` in 22 controls (10 own, 12 older), the record and ADR-0006's reference.
2. **Shards 180 and 181 are taken by all three branches.** Re-tag `named-approver` and `linked-step`, then regenerate `ci.yml`, `package.json` and `run-matrix.sh`.
3. **`CLASSIFIED`** is 1512 here, 1512 in 250C and 1509 in UNIT-STOCK-1, each from 1502. Recompute, do not pick one. This branch and 250C hold the same 1512, so git joins them silently and wrongly.
4. **`expectedTableCount`** is 315 here and 314 in the other two; keep 315 and the new manifest row. Regenerate `schema.snapshot.json`; do not trust its automatic merge.
5. Both sides edit `surface-runtime.ts` (250C) and `semantic-operation-gateway.ts` (UNIT-STOCK-1), in different places. Keep both.
6. With UNIT-STOCK-1, git reports text conflicts in `ci.yml`, `package.json`, `expected-red-live-target.test.ts` and `reachability-producers.ts`. The current BATCH-250 tip and 250C merge with none, so with 250C the doubled 0219, the doubled shards and the wrong count arrive **without any conflict**.
7. Both existing merges (98803f12c, 21330c8cd) are clean: only number, shard, list and count conflicts, plus the renames. No behaviour was changed inside a merge.
8. After the join re-run `named-approver`, `x30-approval-block`, `approval-composes`, `staff-company-memberships`, `purchase-approvals`, `combined-business-rental`, and the live-target architecture test.

## Not verified by reading
- That any test or control actually ran green or red; the record's Gates are empty.
- Lock ordering between `move_approval_hold_people` and enrolment or recovery under load. A cycle would be a loud, retryable deadlock, not a wrong approval.
- The cost of the work list on a record with many requests and many staff.
