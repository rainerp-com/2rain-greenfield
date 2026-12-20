FIX LANE BATCH-250A. Continue branch packet/BATCH-250A from its current tip (git fetch origin; git switch packet/BATCH-250A; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/BATCH-250A.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS (they win over the review and over older briefs):
- F1 must be fixed: the request to add the view applies only to a role written by the change being drafted now. Recorded history, replay, the worker's reproduction, upgrade and undo never meet it. Tests: an old add-only role in the chain, then an unrelated change drafts and goes live; then the change that adds the view; upgrade replay over it; an expected-red control.
- The owner is told about existing roles that may add or change an owner-built record but not view it: one plain line on the roles page naming the role and the missing view. No automatic widening.
- M2-c: 'may not read' is only a policy denial. Any other read failure refuses Approve with its own sentence (could not be read, try again), and never says the owner can.
- M2-a: the sentence says the owner can approve only where that is true for this request; otherwise it names what is missing (another person who may read and approve).
- M2-d and M2-b: the workflow approval page asks the same read gateway as the record page, and hides the summary and the step inputs where that read is refused.
- N1-a: a retired stock link keeps its slip types in the family.
- M1-a: leave as built (fails closed), say so in the record and in the CLI's refusal sentence.
- Do not merge newer batch heads; the batch-250 integrator does that.

===== REVIEW =====
VERDICT: REVISE d6bc78e63

# BATCH-250A: Critical review (LABOUR-COST-1 joined onto batch 249, with N1, M1-M4 and the traces)

Reviewed `origin/packet/BATCH-250A` at `d6bc78e63`, read-only (git show / diff on refs; nothing run,
no tests, no container). Batch 249's own side was not re-read, only the joins.

One thing must be fixed before this joins batch 250 (F1). Everything else holds or is small.
The four SQL joins are right, N1/M1/M2/M3 do what the rulings asked, and the controls are genuine.

Words used: "marked" = a record type given by name only. "Admin" = a role with all permissions.

## Must fix

### F1 (High). The new "a role must also view" refusal also runs on roles saved in the past, and locks Customize

- `packages/customization/src/apply/staff-role.ts:110-115`: `saveStaffRole` now refuses a role that
  names a write on an owner-built record without its view.
- `packages/customization/src/apply.ts:249-262` and `:503`: every draft applies the whole recorded chain
  of changes again from the base release (`customization-service.ts:6060-6061`: the chain is the
  recorded changes plus the new one; `packages/customization/src/candidate.ts:150-163`), and each old
  `saveStaffRole` goes through the same function. There is no "only for the change being drafted"
  exemption for this kind (`chainDecisions`, `apply.ts:521-560`, exempts reports, boards and booking
  rules only). The upgrade replay uses the same function (`upgrade-replay.ts:942`, `:1081`; a refusal is
  reported as `RETIRED_TARGET`, `:832-848`).
- Before LABOUR-COST-1 such a role was legal and worked: the write-needs-read check in the gateway
  first appears in `7237bb49c`.

Concrete failure: a company made a role "Time clerk: may add time cards" (add, no view) last month.
After go-live the owner opens Customize and adds any field. The draft is refused with "A role that may
“Add time card” must also view the record it changes…", pointing at the old role change. The owner
cannot fix it either: the change that would add the view to the role is drafted on top of the same
chain and is refused the same way. Customize is closed for that company, and the release upgrade
reports the role as a retired target.

So the answer to "no existing role breaks at go-live" is: one kind does, and it breaks more than the role.

Smallest fix: ask only for the change being drafted, not on replay. Either run `missingReadBack` in
the service's draft step (next to the unmark holder check, `customization-service.ts:3321-3340`) on
the drafted member(s), or pass "is this the last change" into `saveStaffRole` and skip the check for
earlier ones. Add a test: chain = [record type, role with add only (as recorded before), any later
change] applies; a new role with add only is still refused. Add its expected-red control.

Not executed; this is from reading the code, each step read at the head. No fixture on the branch
holds such a role (the lane changed no fixture role), which is why no test shows it. Whether a demo or
test install does I did not check; no customer does yet.

## 1. The joins by meaning: all four hold both sides

Checked by script, body against body.

- `ledger_record_pl` (0215 over 0211): 0215's body is batch 249's 0211 body plus exactly LABOUR's
  hunks (the same hunks as LABOUR's 0202 to 0206). 0211's posting-rule 'document' line and its comment
  are kept. Both sides present.
- `staff_selected_grants`: `0216_permission_by_name_only.sql` is byte-identical to LABOUR's 0207, on
  top of batch's 0197 body: one extra exclusion for permissions given by name only.
- `staff_narrow_role_holders`: 0217 differs from LABOUR's 0208 by one comment word. It is 0195's body
  plus the "all" narrowing.
- `staff_release_terms`: batch's 0207 body (byte-identical to LABOUR's 0204) plus the unmark clause.
- No later migration on the branch defines any of the four again; 0215-0217 are the last word.

## 2. N1

Holds for stock slips and returns.

- `declare-permission-by-name.ts:46-72` adds the slip and return types of every live stock link whose
  host is in the family, then their lines. A link added after the mark is marked at birth
  (`apply.ts` runs `keepByNameFamilies` after every applied member; the unit test checks mark-then-link
  equals link-then-mark). Unmarking the slip alone while the record stays marked is refused (`:185-199`).
- "Take from stock" on a prepared slip reads the host record as the caller
  (`document-stock-executor.ts:83-134`, a policy denial becomes "unavailable"). Confirmed.

Small items:

- N1-a (Low). A stock link that is retired drops its slip types from the family (`:61`). The slips
  already written keep their marks, but the slip's view can then be unmarked on its own by someone who
  holds it. Concrete: owner retires the parts link on Repair orders; a manager who holds the slip view
  unmarks it; every Admin now reads old slips (items and quantities taken for marked repair orders).
  Fix: do not skip retired operations in `stockTypesOf`.
- N1-b (observation, inferred; no line to point at). Other record types that copy values from a marked record (linked documents,
  credit/refund documents) are separate record types and stay with Admin unless marked themselves.
  This is outside the N1 ruling; the card does not say it. Suggest one sentence on the card.
- Cost reaching people without the view: record profit/loss needs the record's view in SQL
  (`0102:45-55` via `ledger_cost_target_sql`, kept in 0215). Journal has no free text. Notifications,
  AI drafts and AI employees follow the record's trace lines in the packet record; I re-read the AI
  employee and approval lines only. Not traced by me: the first-party stock movement list (it shows item,
  quantity and cost by the stock permission, with the slip's id; I did not confirm it never shows the
  marked record's name). It does not block: what moved in the warehouse belongs to the stock permission
  by design, and the ruling was about the slip records. Worth one look at the hardening week. Exports
  and search were covered in the LABOUR-COST-1 round and are unchanged.

## 3. M1 and M2

M1 holds on the screen path.

- `customization-service.ts:5723-5749`: a rollback that would let Admin have a marked permission again
  needs the person rolling back to hold it; refused before any approval or swap, with a plain sentence.
  The screen passes the signed-in person (`customize-screen.ts:1671`).
- "Revert" after a failed activation (`customization-service.ts:1889-1960`) has no holder check and
  needs none: holders are narrowed only when an activation is verified, so reverting a failed mark gives
  nobody anything they did not have. (Inferred from the trigger's condition; not run.)
- Boot-time rollback refuses customer changes (`composed-application-runtime.ts:814-819`).
- M1-a (Low). The command-line rollback passes no person (`apps/api/scripts/customize-cli.ts:121`), so
  the check runs against the server's own identity (`customization-service.ts:5697-5699`). In the demo
  that identity is the full role, which M3 now strips of marked permissions, so `pnpm customize rollback`
  of a mark is refused with "you do not hold…", and the boot message still sends people there
  (`composed-application-runtime.ts:816-818`). What that identity holds outside the demo I did not trace.
  It does not block: either it holds nothing (refused, safe) or the command line is run by the operator
  of the server, who is outside the staff permission model anyway. Fix: say in the refusal (or the CLI)
  that a mark is rolled back from the Customize screen by someone who holds it.

M2 holds everywhere a decision is taken.

- Record approvals have one decide road: page handler `app-server.ts:1039` → `serving-gateways.ts:483`,
  which returns `readRequired` for Approve when the viewer cannot read the record, before either the
  change or the move path. No batch decide, no API or AI decide road exists (grep of `apps/api`,
  operations agent). The page drops Approve, keeps Decline and says who approves
  (`surface-runtime.ts:7528-7536`).
- Workflow approvals: `workflow-worker.ts:86-144` hides the step's inputs and `:225-237` refuses Approve;
  `workflow_decide_approval` has this one caller (`:244`). An operation the live release no longer has
  is hidden too (fails closed).
- M2-a (Low). The sentence says "the owner always can" (`record-approvals.ts:85`). Not when the owner
  made the request and the approval does not allow self-approval (`0119:262`): then nobody can approve
  and the page says someone can. Concrete: owner asks to change a pay note; the only other approver may
  not read pay notes; the request waits for ever, and each reader is told the owner will approve it.
  Fix: when the viewer is the requester, or no other reader exists, say "Decline it and have someone who
  may read the record ask again", or allow the owner seat. Also, for an already-approved request the
  sentence says "You can decline it" but no Decline button is shown (`surface-runtime.ts:7536`).
- M2-c (Medium, inferred; fix with F1 or record as accepted). "May not read" is decided as "anything
  but an exact read" (`move-approval-service.ts:448-486`): also when the record type has no get query,
  when a company-scoped read meets a request with no company, when the record is not found, or when the
  page's person differs from the request context (`:413-414`). That was harmless while it only hid
  values. Now it also refuses Approve (`serving-gateways.ts:483`), for everyone including the owner,
  while the page says "you may not read this record… the owner always can". I found no ordinary request
  that lands there (the approval suites the lane ran pass), so this is a trap, not a shown failure.
  Fix: refuse Approve only on a policy denial; for "could not be read" keep Approve or say so plainly.
- M2-d (Low, inferred). The workflow check looks for a grant row (`workflow-worker.ts:121-141`), not the
  gateway's answer. A person whose view of the type is narrowed (for example to their own records) holds
  the grant, so they see the inputs and may approve a step on a record the gateway would not show them.
  A tenant-wide step with a company-only membership is hidden (safe side).
- M2-b (Low, inferred). A workflow approval still shows its summary line and operation name
  (`surface-runtime.ts:7567-7570`). The summary is free text the workflow author wrote and can carry
  record values ("Raise Ben to 42/h"). Capability steps (stock take on a marked record) are not hidden
  (`workflow-worker.ts:110-113`); their inputs are ids and digests. Fix: say so in the workflow editor,
  or show "A step on a record you may not read" in place of the summary.

## 4. M3 and M4

- M3: code only. `composed-application-runtime.ts:1267-1280` and `:1617-1668`: the demo full role is no
  longer granted marked permissions and loses the ones it held; the manager keeps them. The grant list
  already leaves them out, so the upsert cannot give them back before the revoke. No script, database or
  volume of a running demo is touched by the branch; the revoke takes effect when a demo next starts
  on this code, which is the intent.
- M4: the composer asks for the view (refusal naming the view) and does not add it. See F1 for what
  that does to roles already saved.
- M4-a (observation; Medium, as ruled, restated; gateway `semantic-operation-gateway.ts:2576`). Existing roles and workflow identities that hold a write without
  the view are refused every write from go-live (`time-totals` M4 test shows this for a workflow
  identity). Nothing tells the owner which roles or workflows these are. Fix: list them on the go-live
  review card, or accept and write it in the release note.

## 5. Tests and controls

- Six controls, each a one-line change that removes the behaviour and names the assertion that reds.
  All six targets exist at the head and are the lines doing the work. I did not run them.
- No assertion weakened. `staff-signin.test.ts` 16 → 18 relations is batch 248's two new tables.
  `time-totals` M4 was rewritten from an update to an unattended create (a workflow may not update
  without a person); it still asserts refused without the view and accepted with it.
- Gaps: no test replays a previously saved role (F1). The M2 test covers one request kind; the gateway
  check sits before both kinds, so one is enough. No test for the command-line rollback (M1-a).
  The slip-unmark refusal is unit-only, as the record says.

## 6. Joining traps for batch 250

Text merges that would be clean but wrong, or that need a hand:

1. Migration numbers. 250C has its own `0215_storage_ever_active_releases.sql` and
   `0216_staff_settle_failed_go_live.sql`. No function overlaps with 250A's 0215-0217, so order between
   them is free, but one side must be renumbered, and 250A's numbers are named in 25 manifest entries
   across 13 files in `test/evidence/` (LABOUR-COST-1, ROLE-PUBLISH-SIGNED-1, JOB-PROFITABILITY-1/2,
   COST-OBJECT-SOURCES-1/2, OWNER-SEAT-2, …) and 250C's in 3 files. Use the renumber script; a
   hand rename will leave controls pointing at the other branch's file with the same number.
   Whichever lands last must still be the last definition of `ledger_record_pl`,
   `staff_selected_grants`, `staff_narrow_role_holders` and `staff_release_terms` (true today; 250B adds
   no migration, 250C defines none of them).
2. Shards. A shard's files are named by the first line of each test file
   (`// postgres-suite: postgres-<n>`, read by `scripts/postgres-shards.mjs`). All three branches put
   their new files in 171 and 172 (250B also 173-175). The tags are in different files, so git joins
   them with no conflict and shards 171 and 172 end up holding three branches' files, over the time
   budget. `package.json`, `ci.yml` and `run-matrix.sh` conflict between A and B (different blocks at
   one spot) and merge clean between A and C (identical lines). Do not resolve any of these by hand:
   run `pack-postgres-shards`, then `regen-shared`, and let them say the count.
3. `test/architecture/expected-red-live-target.test.ts` `CLASSIFIED`: base 1485; A 1489, B 1487, C 1494.
   The joined value is no side's number. If no entry is counted twice it is 1485 + 4 + 2 + 9 = 1500;
   let the test say.
4. `package.json` unit list, `test/helpers/reachability-producers.ts`,
   `test/architecture/repository-hygiene.test.ts`: all three add lines at the same spot. Keep every
   line, in producer order (architecture test 248).
5. `db/schema.snapshot.json`: changed by A and C. Regenerate, do not merge.
6. `packages/postgres-provider/src/customization-service.ts`: hunks do not overlap (A around 850, 3009,
   3218, 3321, 5691-5750; B around 570, 661, 4046; C around 585, 1343, 4137, 4484). Clean by text and,
   as far as I read, by meaning: B's "LIVE" line reads verified receipts and C's settle of a failed
   go-live touches no policy table.
7. `apps/web/src/surface-runtime.ts` (A and B): no overlapping hunks; B's are elsewhere in the file.
   `rollback(…, actor)` in `customize-screen.ts` is A's only; B does not touch that file. If a later
   merge takes the other side there, M1 silently checks the server identity instead of the person
   (the parameter is optional). Making `actor` required for the screen path would close that.
8. Reader rung 141 is A's only; B and C add none.

## What is inferred, not read end to end

F1's reach into real installs; revert-after-failure needing no check; N1-b; M2-b's "summary can carry
values"; M2-c and M2-d; what the command line's identity holds outside the demo; the stock movement list; that controls and tests pass (nothing was run here; the lane's record
says full CI, browser suites and the schema check were not run by it either).
