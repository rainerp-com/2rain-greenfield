You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-250 from origin/main (a90d7caec or newer; batch 249 is in it). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-250. TOPIC: INTEGRATOR LANE. Join four accepted pieces onto main by meaning, never by taking one side blindly. You write no new feature.

MERGE, one merge commit each, in this order (merge, never rebase or squash). Check each tip first; if a tip differs, STOP and say so:
 1. packet/BATCH-250A 5100b86f2 (keeps migrations 0215, 0216, 0217)
 2. packet/BATCH-250B 7a754fc1c (no migration)
 3. packet/FIELD-ID-CHOICE-1 aa2f41a42 (its 0215_storage_ever_active_releases.sql becomes 0218; re-point every control, claim, document and snapshot that names it)
 4. packet/TIME-ZONE-DATA-1 fe6f7e6af (no migration)
NOT here: BATCH-250C, LABOUR-COST-2, BILLING-MANY-1, OWNER-APPROVER-1, UNIT-STOCK-1. BATCH-250C joins on top of your branch later (it will take 0219 and up), so leave it a clean tree.

TRAPS (the reviews are attached below; their joining sections are binding):
 - staff-main.ts: use the merged text in the TIME-ZONE-DATA-1 review; afterwards `git grep -c "await databaseSetting(" apps/api/src/staff-main.ts` prints exactly 13. Taking batch 249's side silently drops the zone check for the contact reader and sign-in.
 - BATCH-250A review section 6.
 - Shard and reader-rung numbers may clash: use scripts/renumber-rungs.mjs and scripts/regen-shared.mjs. package.json test lists follow the order in the reachability producers. Regenerate db/schema.snapshot.json on an en_US.UTF-8 cluster; never hand-merge it.

OWED WHILE JOINING:
 a. 250B: a test that presses Save while a change is going live, with an expected-red control on that refusal.
 b. 250B claims: say that preparation took 52-86 s after each "Send for review" with the worker checking every 1 s, against a default of 30 s.
 c. 250B record: the home page and the invitation link are opened directly, not clicked.
 d. 250B: an emptied request list must not say the server did not answer (fix, with a test).
 e. 250B: correct the two test headers: stock value is read in the database, not on a page.
 f. FIELD-ID-CHOICE-1 record: one line on worst-case compiles (1 + k, k up to 98).
 g. Small, from the batch 249 G1 review: one sentence in the record that the drafting server may finish a draft without its lock if only that lock's connection dies (never silent). List as follow-ups: the document scanner's pool has no listener; the drafting, contact and identity pools have no test; no control pins the per-connection listener alone.
 h. scripts/remerge-packet.sh line 261 and test/unit/remerge-packet.test.ts insist that origin is arpabove/arp. The program is back on rainerp-com/2rain-greenfield: accept that one as the current repository. Keep accepting run URLs of all three addresses (check-record-ci-tier.mjs), and make its messages name the current one.

RUN on the merged tree, at most two PostgreSQL files at a time: every PostgreSQL file any of the four pieces adds or touches, from-blank-purchase, from-blank-sale, the two owner-clicks journeys if a browser installs in the sandbox (say plainly if it does not), and every control in the four pieces' manifests whose file was changed by more than one piece or was re-pointed. Typecheck, `tsc -p tsconfig.build.json --noEmit`, eslint and prettier on touched files, test:unit, the architecture tests, regen-shared --check.
RECORD: docs/execution/packets/BATCH-250.md; name each merge, each conflict resolved by meaning, and what was not run. Line 4 `CI tier: pending full`.
FINAL MESSAGE as above, plus every conflict where both sides changed the same behaviour.

===== REVIEW BATCH-250A =====
VERDICT: ACCEPT 5100b86f2

Round 2 at the end of this file is the current word; it supersedes the "Must fix" text below (round 1, REVISE at d6bc78e63).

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

## Round 2 (confirm, delta d6bc78e63..5100b86f2, code head bd3714b00)

Round 1 verdict was `REVISE d6bc78e63`. Read only the delta, read-only, nothing run.
Verdict now: ACCEPT. F1 is closed; every round-1 item is fixed or settled by a recorded ruling.
Two small wording items remain (R2-1, R2-2), neither blocks.

### 1. F1: closed

- `saveStaffRole` no longer asks for the view (`packages/customization/src/apply/staff-role.ts:149-170`),
  so replay of the recorded chain, the worker's reproduction, go-live and the upgrade replay never meet it.
  They all apply members through that function and nothing else asks.
- The view is asked once, in the draft step, of the change being recorded now
  (`customization-service.ts:3244-3256`, `draftedRoleMissingRead`, `staff-role.ts:99-117`). It is checked
  against the finished candidate, so a set that adds a record type and a role together is judged whole.
- A set with several members: every `saveStaffRole` member is checked, other members are skipped. Right.
- A revision of an old request goes through the same draft step, so it is asked, as a change drafted now.
- A role edited again without touching its writes (say, renamed) is asked for the view too, because the
  drafted change carries the role's whole permission list. That is consistent with the new line on the
  roles page, which tells the owner to add the view (`component-registry.ts:2155-2162`,
  `staff-role-draft.ts:252-256`). One consequence to know: a staff author who does not hold the view
  cannot edit such a role at all; the owner can. Fine as a rule, not a defect.
- There is one place that records a change (`customization-service.ts:3466`, inside the draft step);
  the worker's re-admission of stored bytes (`:4415-4435`) and the confirmed-change check (`:3970-3995`)
  do not call the new check; the staff preview's only early returns before the check are refusals.
  Undo: Customize has no undo that drafts an inverse change (rollback swaps releases; the assistant's
  Undo, `apps/api/src/assistant-endpoint.ts:444-475`, reverses record edits), so nothing there meets it.
- The PostgreSQL journey drafts a real add-less-view role through the service and gets the refusal with
  its sentence, then drafts and activates the role with the view and an unrelated field on top
  (`test/postgres/by-name-narrows-holders.test.ts`, F1 block). So the check is live on the real
  candidate shape; the record lists that file 1/0 at `bd3714b00` (the lane's run, not mine).
- Test: an old add-only role, then an unrelated change, then the fix, each applies; the upgrade replay
  takes both chains; a new add-only role is still asked. Control `b250f-f1-replay-never-asks-view` puts
  the refusal back into `saveStaffRole` and reds it; `b250f-f1-draft-step-asks-view` removes the draft
  step's refusal and reds the PostgreSQL journey. Both genuine.
- Not shown by a test, as the record says: an old role inside a real PostgreSQL chain (it cannot be
  recorded through the product any more). The unit chain covers the same functions.

### 2. Workflow page and worker (M2-b, M2-d)

- The page now asks the same read gateway as the record page (`apps/web/src/workflow-approvals.ts:47-71`,
  wired at `app-server.ts:1095-1097`), so a narrowed view is respected. The worker's grant check stays
  underneath as a floor. Where the read is refused the summary, inputs and Approve are all gone and the
  heading is a fixed sentence (`surface-runtime.ts:7597-7601`); Approve posted by hand is refused before
  the worker is asked (`workflow-approvals.ts:133-148`). A create step asks the type's read, not a record
  that does not exist yet.
- Can a step be left that nobody can approve? Yes, and it is not told quite plainly. In three cases the read is "unavailable" for everyone
  and stays so: the live release no longer has the step's operation; the step is tenant-wide and the
  record type's read is per company (`record-read-state.ts:67-68`); the record no longer comes back.
  Decline is always offered and named, so the step is never stuck.
- R2-1 (Low). In those cases the page says "could not be read just now… Try again in a moment, or
  decline it" (`surface-runtime.ts:7586-7587`; same for record approvals, `record-approvals.ts:99-100`).
  "Just now" and "try again" are not true when it will never be readable. Concrete: a tenant-wide step
  that writes a per-company record shows that sentence to every approver for ever; a person retries
  instead of declining. Smallest fix: "If this keeps happening, decline it and start it again." Whether
  a tenant-wide step on a per-company record can be made at all I did not trace (inferred from the
  nullable company on the approval row).
- R2-2 (Low). For a create step, any answer but "eligible" from the eligibility preview is reported as
  "may not read" (`record-read-state.ts:69-78`), so an unavailable preview is told as a permission
  matter. Safe side; wording only.
- Capability steps (stock take on a marked record) are still not asked, as built and as recorded.

### 3. M2-c split: right

- One function decides (`packages/runtime/src/record-read-state.ts`): only the gateway's policy denial is
  "may not read"; no get query, no company for a per-company read, record not returned, or another
  person's view are "could not be read". Both refuse Approve, with different codes and sentences
  (`serving-gateways.ts:483-486`, `record-approvals.ts:109-125`), and values stay hidden in both.
- M2-a: the owner is named only when the request lets its requester decide; otherwise the page says
  another reader who did not ask must approve, and what to do if there is nobody. An approved request
  no longer mentions Decline. The flag is read from the operation in the live release, defaulting to the
  cautious sentence.

### 4. Controls and assertions

- Fourteen controls in `test/evidence/BATCH-250A.expected-red.json` (six from round 1, eight new) plus
  `LABOUR-COST-1`'s `lcr5`, re-pointed at the shared read-state line and still removing the hiding:
  the record's fifteen. The eight new ones each change the one line that does the work and name the
  assertion that reds. The M2 control is re-pointed at the two-line refusal. The M4 control's text is
  unchanged: it now matches the same `if` inside `draftedRoleMissingRead` (one match in the file), which
  is the line that asks. None run by me.
- No assertion weakened. Removed test lines are the old M4 call (now asked of the draft step, same
  message) and the fixed-sentence check on the approvals page. That one is replaced by a stronger pair:
  the page must carry the exact sentence for "requester may not decide" and must not say "the owner
  always can" (the request in the test is the owner's own).
- Other round-1 items: N1-a fixed (retired link keeps its slips; test and control); N1-b one sentence on
  the card; M1-a the command line says where a mark is rolled back; trap 7 the screen's `actor` argument
  can no longer be left out.

### Inferred in this round

Reachability of the "always unavailable" cases; that tests and controls pass (the record lists full CI,
browser suites and the schema check as not run by the lane).

===== REVIEW BATCH-250B =====
VERDICT: ACCEPT 7a754fc1c

Independent read-only review of `origin/packet/BATCH-250B` at `7a754fc1c` (code head `12bf19320`; the tip changes only the record). I read it in `/home/rvham/2rain-fix242` with git show, diff, log and grep, and a `git archive` of the head into `/tmp/claude-1000/rev250b/head`. I ran nothing, so every green, red and timing figure below is the lane's. What I only inferred is listed at the end. My findings are numbered W1-W6 so they do not clash with the earlier review's F4.

Why ACCEPT: both claims are true sentence by sentence by my reading. R3-R8 and R10 are closed. R9 is half closed and the record says so. The F4 fix is at its cause and shows nobody more than they are entitled to. I found no production defect, and no assertion that was weakened or removed. What is left is wording and disclosure (W1-W3) and small follow-ups (W4-W6). None of it changes a journey or a count.

## Findings, worst first

**W1 (F4 fix: a safety sentence with no test; medium, follow-up).** The record says "saving and every write keep the authoring read (a save on a moving base is refused as before)" (`docs/execution/packets/BATCH-250B.md:19, :51`). The test comment says "A save on that page is still refused" (`test/postgres/customize-release-switch.test.ts:150-152`). Neither test presses Save; the deterministic one only opens the page (`:153-207`).

By reading, the sentence is **true**, but not for the reason the record gives:
- The Save POST takes `draft.save` from the same page read (`surface-runtime.ts:2323-2340`), and that read now falls back to `PINNED_STAFF_DEFINITION_SQL` (`staff-field-preview.ts:555`, `:114-139`). So the save no longer "keeps the authoring read".
- `#draft`'s first check compares the page's base with `readVerifiedServing` (`customization-service.ts:3071-3078`, `:6504-6527`). That reads `servingPointersSql`, which does not require the physical and verified pointers to agree (`verified-release-generation.ts:13-29`). Inside the switch window this check passes.
- The refusal comes later, under the release-scope lock (`:3229-3240`, `#locked` `:5747-5793`):
  - On the ERP's drafting-only connection, `#provenPointer` refuses with `CUSTOMIZE_ACTIVATION_UNVERIFIED`, "A change is still going live. Try again in a minute." (`:5796-5808`).
  - On the full connection, `#repair` reads the physical pointer, whose fence is ahead of the page's base, so `matchesStaffPreview(locked, preview)` gives `CUSTOMIZE_DRAFT_STALE`.
- Scenario if that lock-time check were ever loosened: Save during a switch would store a draft on the release being replaced, and nothing would fail. That is the only guard, and it has neither a test nor a control. The brief asks for both for each "cannot happen" claim.
- Fix: in the deterministic test, press Save in the moved-pointer state and assert the refusal sentence. Add a control on the `#provenPointer` refusal. Reword record line 19 to "a save is refused under the release lock while a change is going live".

**W2 (waits a real owner suffers are not stated; medium, wording).** The bounds are honest, and each is measured in the record. What they mean for an owner is said nowhere:
- **Preparation:** the worker took 52.6-85.7 s per design in the final runs, once over 90 s (`BATCH-250B.md:20`). That is with `STAFF_WORKER_INTERVAL_SECONDS: '1'` (`test/helpers/staff-worker-process.ts:34`); the default is 30 s (`apps/api/src/staff-main.ts:331`). So **a real owner waits more than a minute after every Send for review before they can approve**, four times per cycle. On a default deployment add up to a 30 s pass for preparation and again for go-live.
- **Save draft** takes up to 25.0 s. **Go-live** is bounded at 120 s by `waitUntilLive`, but its times are not in the record.
- **The interval is a non-default hosting setting**, like `STAFF_ERP_DRAFTING=on`. The claims name the drafting setting as a hosting step and leave this one out. It changes only time, not whether the owner can do it.
- **Fix:** one sentence in each claim or in the record, e.g. "worker every 1 s (default 30 s); the owner waited about 1-1.5 min per design for preparation".
- **Stale comment:** `COMPILE_WAIT`'s comment still says "8.4-19.4 s ... every other step at most 6.1 s" (`test/helpers/owner-clicks.ts:40-45`), while the record says 8.1-25.0 s and 11.2 s.

**W3 (disclosure; low).** OWNER-JOURNEYS-5's record said "(d) home is typed, as before" (`OWNER-JOURNEYS-5.md:24`). This record dropped it. `openBuilder` and `waitUntilLive` call `o.home()`, which is `page.goto(origin + '/')` (`owner-clicks.ts:434-438`), before each design and after each go-live. The invitation link is typed too. Typing an address is still the owner's own browser, so the claim stands. But a claim worded "by clicking only" should keep that sentence.

**W4 (R9 half closed; low, listed).** The app's title reads now come after the listing commits, each in its own short transaction, at most 16 (`apps/api/src/staff-identity.ts:540-557`). The control `decisions-title-lock-ends` is genuine (`decisions-title-reads.test.ts:120-128`). But the database listing `staff_review_choices` (0208) still holds its share lock on the release pointer across its own up-to-64 terms reads. That was R9's scenario. The record lists it as a gap needing a migration, which is honest. A side effect: past 16 pending designs, the rest show the database's cut label.

**W5 (list script; low).** In `surface-client.ts`, a fetched page that has no `[data-review-requests]` section counts as a failed answer. If the list empties while a tab watches it (I infer a withdrawal in another tab would do it), after about 60 s the page says "This list stopped changing by itself after the server did not answer", which is false. Treat a page without the section as "nothing waits" and stop quietly.

**W6 (comments; low).** Both test headers say the owner reads "stock on hand, its value and the trial balance on the product's pages" (`owner-clicks-purchase.test.ts:65`, `owner-clicks-sale.test.ts:62-63`). The value is not read on a page; that is a listed gap. The inline comments (`:294-298`, `:337-342`) and the claims themselves are right.

## 1. The two claims, sentence by sentence against the tests (read)

**Purchase (`BATCH-250B.md:11`): every sentence is true.**
- **Three hosting steps:** named word for word with the ruling's clause. `STAFF_ERP_DRAFTING: 'on'` is set at `staff-browser-fixture.ts:967`. The counted debts are exactly install and invite (`owner-clicks-purchase.test.ts:384-387`); the third step is named, not counted, as the ruling allows.
- **Processes:** ERP and identity come from `staff-main.ts`, each with its own login (`staff-browser-fixture.ts:954-969`). The worker runs as `staff services` with `STAFF_SERVICES=worker`. Its publishing login is the database superuser (`staff-worker-process.ts:32`), which the operations page calls "the installation-owned publishing login". In deployed mode the in-process writer, drafting service and publisher throw on use (`staff-browser-fixture.ts:619-636`). The request handler forwards to the deployed ERP and logs every request (`:1010-1018`).
- **Designs:** four, each clicked on Customize (`owner-clicks-designs.ts:145-254`), saved, sent, and picked on Decisions by its exact title.
  - The own-approval note and its help line are read word for word (`:353-366`), then "Approve my own change" is pressed.
  - The owner then waits on Customize with no reload: `requestLine` only reads the page (`owner-clicks.ts:581-592`). The line must equal `title + ': ' + LIVE_OWN` exactly (`owner-clicks-designs.ts:396-418`), so "change by itself to 'Live: made live by the staff worker. Approved by you, its author: …'" is true.
- **Amounts:** request 5 at 7, arrival 5 at 4, bill SB-000001 for 20, payment OUT-000001 for 20 applied. Each is read on its page before Confirm (`:160-291`).
- **On the product's pages:** "Stock by item" On hand 5 and "Inventory value" On hand 5, both from the sidebar. The trial balance is clicked from the company page and its rows asserted exactly: Cash 20.00 credit, Inventory 20.00 debit, Balanced (`owner-clicks-journey.ts:304-324`; test `:299-319`).
- **In the database:** one stock movement 5/20, net by role, both documents settled. `assertOwnApprovals` (`owner-clicks-designs.ts:430-458`) requires one person on Staff and four `release_approvals` rows joined to them with reason `sole-owner`; an approver not on Staff drops out of the join and the count fails.
- **Nothing done for the owner:** database handles only read. The page's request log matches the ERP listener's one for one. The only exemptions are searches dropped during the one fast pick, and the list's own background GETs that a navigation cut (`owner-clicks.ts:155-187`, `owner-clicks-journey.ts:104-124`). Any 4xx/5xx answer or console error fails the run.

**Sale (`:12`): every sentence is true.**
- **Designs:** they match `SALE_DESIGNS` (`owner-clicks-purchase-designs.ts:117-140`: "Take at moving average cost", limit "Batch size", invoice CB).
- **Amounts:** 10 received at 2.50, 6 shipped at CAD 15 cost, invoice CB-000001 for 33.06, payment RC-000001 applied.
- **Trial balance on screen, asserted exactly** (`owner-clicks-sale.test.ts:347-373`): Undeposited funds 33.06, Inventory 10.00, Accrued liabilities 25.00 credit, Revenue 33.06, Cost of sales 15.00, 58.06 Balanced.
- **What is left over:** "CAD 25 of goods received from the supplier and not yet billed" is said, and asserted both on screen and as `accrued_liability: '-2500'` (`:385-396`). "Nothing owed by the customer" is true: receivable 0 and both documents settled.

**Answers to question 1:**
- Exactly three hosting steps are named, `STAFF_ERP_DRAFTING=on` included. The 1-second worker interval is not named (W2).
- Every on-screen reading of stock and books is on the product's own pages.
- Not clicks, all disclosed or stated: the virtual passkey authenticator, the one server process, no sales tax. The typed home and invitation addresses are disclosed in the old record but not in this one (W3).

## 2. The F4 fix

- **Cause (read):** `ACTIVE_STAFF_DEFINITION_SQL` requires the physical pointer to equal the verified one (`staff-field-preview.ts:68-87`). Between the swap and its verification they differ, so the Builder had no definition and answered 404 (`surface-runtime.ts:2582`). That is the cause, and the fix is placed there.
- **Entitlement (read): nobody sees more than before.** `PINNED_STAFF_DEFINITION_SQL` (`:100-112`) is limited to the trusted tenant and environment. It requires the release's admission with its own verification evidence, and the release id and content hash of the view the server issued for this request, which is what the ERP already serves. It keeps `EXISTS (customization_permission_roles())`.
  - The control `builder-author-grant-pinned` is genuine. A non-author fails the strict read's EXISTS, falls through to the pinned read, and without the check opens the page; that kills `staff-field-preview.test.ts:95`.
  - A release that was never admitted has no admission row.
- **Writes:** the refund panel (`:1235-1250`, reverted in `12bf19320` when `staff-refund-preview.test.ts:207-240` went red), the refund and role drafts and `#guidedRefund` keep the strict read. The Builder's own Save reads through the fallback, and is refused under the lock (W1).
- **The tests:** the deterministic test moves the physical pointer ahead with triggers off (`customize-release-switch.test.ts:183-204`). The loop test runs four loops across two deployed go-lives and requires at least four openings during or across a switch, each answered 200 with the heading "Customize" (`:23-144`). The lane reports 8 straddling openings of 48.

## 3. R3-R10

| Item | State, by reading |
|---|---|
| R3 | Closed: note, help line and Live line read word for word; four rows with the owner's name and `sole-owner`; control `purchase-click-approvals-own` |
| R4 | Closed: cause fixed (section 2). The list retries five times (pauses 4, 8, 12, 16, 20 s), then says it stopped and to reload. The journeys wait on Customize again, so a 404 on the list's fetch now fails them. Control `request-list-retries` kills `review-request-list-browser.test.ts:120`. See W5 |
| R5 | Closed: `STEP_WAIT` is 20 s for every step; `COMPILE_WAIT` 60 s only for Save draft (`owner-clicks-designs.ts:81`). The named longer waits are not steps: preparation 180 s, Live 120 s, Decisions row 90 s. See W2 |
| R6 | Closed: P1 (`app-server.ts:998-1005`: 500 plus the fallback header, behaviour otherwise unchanged; control kills `surface-data-binding.test.ts:8342`); W2 sentence corrected (`from-blank-debts.ts:229-238` and both from-blank tests); C1 control `purchase-click-page-4xx`; fast pick `chooseFast` once in the purchase (`:217`), with a second "Seal…" product and the saved bill checked to hold Seal kit, not Seal ring; shards 171-175 |
| R7 | Closed: every created record type is named (three, then "and N more") and other changes are counted (`change-title.ts:56-96`) |
| R8 | Closed: only the `<ul>` is replaced; focus returns to the same control of the same line; a separate status line announces the change; nothing is fetched while the tab is hidden (that pause has no test; listed) |
| R9 | Half closed (W4) |
| R10 | Renamed, with an accurate claim (`OWNER-JOURNEYS-4.expected-red.json:132-148`) |

**Would a real owner wait over a minute? Yes:** about 1-1.5 minutes after each Send for review (lane's sandbox, 1 s worker), up to 25 s on Save draft, and longer on a default 30 s worker (W2). These are honest bounds, not a hidden slowdown, but they should be said.

## 4. The listed gaps

Neither claim depends on "Inventory value shows no cost". On screen both claims say only "N on hand" (On hand on Stock by item and on Inventory value) and the trial balance, which is the ledger, not the stock valuation. The stock value is claimed only "in the database". The `staff_review_choices` lock is not used by either claim. Only the two test headers overstate (W6).

## 5. Controls and weakening

**Controls:** the seven new controls are genuine by reading. Each mutation sits on the working line, and each kill is the assertion that matters (assertions opened for all seven):
- `customize-shown-during-switch`: the fallback returns null, so the page answers 404.
- `builder-author-grant-pinned`: see section 2.
- `fragment-error-not-hidden`: 500 becomes 200.
- `request-list-retries`: the list stops after one failure; the third fetch never happens.
- `decisions-title-lock-ends`: the titles are read inside the listing again, so the pointer is held.
- `purchase-click-approvals-own`: the 0209 trigger stores another reason, and the row check fails. This relies on the Live line not depending on the reason; the lane reports it red with the declared message.
- `purchase-click-page-4xx`: Inventory value answers 410.

Re-pointed controls keep their meaning, and `refund-active-request-snapshot` is back at its base anchor. **Missing:** a test and control for W1.

**Weakening: none found** across every file the lane changed after the first merge (`git log --first-parent --no-merges ebf9d4ef2..7a754fc1c`). The removed lines are:
- **The three click tests:** the old headers; `designTitle(name)`, replaced by exact titles that are themselves checked to be well formed; one `o.choose`, now `chooseFast` with stronger assertions; and the two-argument `assertBrowserOnly`. Its new third argument exempts only aborted fast-pick searches and aborted GET text/html list fetches.
- **`waitUntilLive`:** it lost its 90 s sidebar poll on home but checks the sidebar after Live.
- **`staff-review-recovery.test.ts:531`:** APPROVED became LIVE, the product change OWNER-JOURNEYS-5 made, and the Live sentence is now also asserted.
- **`surface-runtime-contract.test.ts`:** "waiting for a person does not fetch" became "watches at 15 s", a stated behaviour change with a new assertion.
- **`change-title.test.ts`:** the R7 titles.
- **From-blank files:** the W2 comments.

**Merges:** `9c4b6458d` changed no journey file; the files both sides touched are `expected-red-live-target.test.ts` and `posting-rule-customize-form.test.ts`. `ebf9d4ef2` keeps both out-of-process ERP paths in the fixture, and each calls `onErpRequest` (`staff-browser-fixture.ts:998-1018`).

## What I only inferred

- Nothing was run. All green, red and timing figures, and "seen once", are the lane's, from its sandbox (Node 22.23.5, two journeys at a time). No CI run exists yet ("CI tier: pending full"). OWNER-JOURNEYS-5's review counted only on a green batch CI run; this lane's brief makes sandbox runs the evidence, so the counts below rest on those, under the condition in the last two lines.
- W1's lock-time refusal: I read `#locked`, `#provenPointer` and `#repair`. I did not trace which connection the deployed ERP's drafts use (the comments say drafting-only), or `readPointer`'s SQL. Either path refuses by my reading.
- That a view is issued per request from the verified pointer, so the pinned read never names a release the ERP does not serve this request.
- That `staff_review_decision` writes nothing (as in the last review).
- What triggers W5 (a list that empties while watched).
- The control results, and the anchors' counts in the merged tree.

PURCHASE: COUNT because every step after the three named hosting steps is the owner's own click or typing in a real browser against the deployed `staff-main.ts` processes, with a one-for-one request log and no database write or in-process service. Every sentence of the claim matches an assertion, and stock on hand and the trial balance are read on the product's own pages. The evidence is the lane's three green sandbox runs, which the brief makes the evidence; the count is withdrawn if the batch's full CI reds this journey.
SALE: COUNT because the same holds for the sale, the claim now honestly says what is left over (CAD 25 received from the supplier and not billed, asserted on the trial balance and in the database), and nothing in it depends on the Inventory value cost gap. The same CI condition applies.

===== REVIEW FIELD-ID-CHOICE-1 =====
VERDICT: ACCEPT aa2f41a42

FIELD-ID-CHOICE-1, Critical review (independent; I did not write it).
Read-only: `git show` / `git diff` / `git grep` in `~/2rain-fix242`. Nothing was run: no tests, no container, no pnpm.
Scope read: `52a18c5ea..b1077cd5e` (22 files), the record, the brief, the controls manifest, the three new test files. No pull request exists for the branch, so there is no CI evidence either (the record says the same).

## Short version

The idea is sound and it fails closed: I found no way for it to write one company's data into another's, or to retype, drop or rename a column that holds records. But the check that decides "same type or another type" compares two different spellings of the same type, so every text column looks like "another type". The rule therefore fires in the ordinary same-shape case too, which is the case the brief says must keep its identity. That is one small fix plus tests that would have caught it. Two further things need a decision before it lands: numbers are used up by ordinary lapses, and the automatic numbering is what ruling 6 said not to build.

## Findings, worst first

### F1 (must fix) Text columns always look like "another type"

- `packages/postgres-provider/src/label-key-choice.ts:54` reads the type with `format_type(...)`, which PostgreSQL spells `character varying(240)`.
- The compiled plan spells it `varchar(240)` (`packages/compiler/src/storage.ts:3607`, used at `:3822`).
- `packages/customization/src/label-key.ts:131` (fields) and `:162` (record types) compare the two strings as they are. The materializer never does that: it goes through `catalogType()` (`module-storage-materializer.ts:6801`, used at `:1889`).
- Both spellings are pinned by tests: the compiled plan as `varchar(240)` (`test/unit/customization.test.ts:1120`), the catalog as `character varying(240)` (`test/postgres/staff-same-label-other-type.test.ts:187`).

Concrete failures (all traced in code, none run):

1. **Same text field after a lapse.** "Notes" (text) is prepared for review, the review lapses, the author sends the same field again. The column exists, the live release does not hold it, `'character varying(240)' !== 'varchar(240)'`, so it is stored as `notes_2` and gets a second column. Rule 6 of the brief ("an abandoned item of the same shape keeps its identity") is broken for the most common field type.
2. **Two companies, same text field.** Company B has "Notes" (text) live on the shared Item record. Company A adds "Notes" (text). `held` only looks at A's own release (`label-key.ts:120`), so A gets `notes_2`, the next company `notes_3`, and the 99th company is told `"Notes" has been used too many times with other types` (`customization-service.ts` `#draft`, the `exhausted` branch). Before this packet they all shared one column.
3. **Any record type.** A record type's first field is text, so line 162 is true for every record type whose table already exists and is not in this company's live release. The second company to create "Vehicle" with the same fields gets `vehicle_2`. If the same change also carries lines, links or anything else addressed to the record type, those members still point at the label's identity (`apps/web/src/customize-screen.ts:3043`, `apply/priced-record.ts:151`, every generated document set in `linked-document-draft.ts`), so the second compile refuses a change that goes live today. This is a regression for the document sets an owner needs for a purchase or a sale.
4. **Rollback, then add again (inferred).** A company has "Notes" (text) live with values, rolls back to before it, and adds "Notes" (text) again. Before, by my reading: the same identity, so the same column and its values. Now: `notes_2`, an empty column; the old values stay in the old column and no screen shows them. I did not trace the rollback path itself.

Why the tests did not see it:
- `same-shape-keeps-identity` and its unit test use only `numeric(18,2)` on a hand-written map (`test/unit/label-key.test.ts:259`).
- The same-shape case on the staff path is a choice field, stored as `text`, the one type both spellings agree on.
- In `field-id-choice-shared.test.ts` the abandoned Vehicle has a text "Name", so the record type would be keyed even if "Plate" had not changed: the test cannot tell the rule from the bug.
- Line 162 has no control at all.

Smallest fix: normalise once, in `label-key-choice.ts`, with the materializer's own `catalogType()` (export it; do not write a second copy). Add: a same-shape **text** field through the staff path after a lapse (key stays absent, one column); a same-shape record type against the real catalog (stays unkeyed); a second company adding a same-shape text field (unkeyed, shares); a control on line 162.

### F2 (must fix or rule on) A number is used up by every lapse, and a same-shape numbered column is never shared

`label-key.ts:141` and `:172` skip **any** existing numbered column or table, also one of exactly the candidate's shape.

- "Amount" (number) is stored as `amount_2`, prepared, and the review lapses. The author sends it again unchanged: `amount` is still text, `amount_2` now exists, so the new draft is `amount_3`. Each lapse or withdrawal leaves one more column on a table every company shares.
- Company A has `amount_2` (number) live. Company C wants "Amount" as a number too: it gets `amount_3`. At most 98 companies can ever hold the second type of a label on a shared record type; one company can use up the numbers for all (draft, prepare, withdraw, 98 times), after which every company is refused for that label.
- Replay: the staff test replays the draft **before** the storage is prepared (`staff-same-label-other-type.test.ts`, the `replay` lines). After the worker has prepared `amount_2`, the same request again is not `reused`: it stores a new patch with `amount_3`. The record's "decided once, replay stores the same bytes" holds only until prepare.

Smallest fix, for fields: when trying a number, accept an existing column whose type equals the candidate's (the same test the unkeyed identity gets), and skip only those of another type. The materializer then decides, as it does for any shared identity. Add a test: lapse of `amount_2`, send again, still `amount_2`; replay after prepare is `reused`. For record types it is not that small: a numbered table's columns have other physical names, so the candidate must be compiled under each number to compare. Either do that, or keep "skip any existing table" for record types and write the 98-shape limit in the record as a ruling.

### F3 (coordinator decision) This is the automatic `<slug>_2` that ruling 6 excluded

The STORAGE-RETIRE-2 fix brief (`lane-briefs/STORAGE-RETIRE-2-fix.md`, item 6) approved the key "with the reviewer's conditions (no key = today's ID byte for byte; explicit, validated, fixed once released; both builders can set it; no automatic <slug>_2)". The lane brief for this packet asks for the rule as built, so the lane followed its brief. The two documents disagree; I am not passing that silently. My reasons then were the ones F2 shows now: the choice is the same for every company, so companies meet on the same numbers, and which number comes back says something about others (F5). If the automatic rule stays, F2's fix is what makes it tolerable. Also not built: neither builder (form, in-app AI) can set a key; the schema text tells the AI to leave it out (`record-members.ts`, `labelKey.describe`).

### F4 (must fix, small) A keyed record type breaks members that name it by label

Even after F1, when a record type is rightly keyed:
- The form and the document-set builders compute the record type's ID from its label for the other members of the same change (`customize-screen.ts:3043`; `linked-document-draft.ts:452, 793, 874, 1042, 1372, 1601, 1727, 1794`; `customer-credit-refund.ts:331`). After keying, those members address a record type that is not there.
- `apply/priced-record.ts:151` ignores `patch.key` outright: a priced record type with a key builds its line table and price rule on the unkeyed ID.
- `record-type-reuse.ts:98-99, 286, 803` find "the existing record type" by label; a live `vehicle_2` is looked for as `custom_vehicle`.

The same holds for a keyed **field**: a later member of the same change that names it by its label's ID (a list column, a rule, a posting line) no longer finds it.

I did not find any of these attaching to a wrong record (the unkeyed ID is not live for that company, so there is nothing to find). The result is a refusal, but its wording comes from whichever member fails first. Example read in code: "Vehicle" with lines from the form, keyed to `vehicle_2`; the line table member still names `custom_vehicle`, and the owner reads "Choose a tenant record type for this line table." (`apply/line-table.ts:52-56`), which says nothing true about what happened. The record lists sets and sharing as a follow-up and says "refused loudly"; loud, yes, plain, no. Other members' sentences were not read. Smallest fix: in `#draft`, when a record type would be keyed and the change has other members, refuse with one plain sentence instead of compiling again; make `priced-record.ts:151` use `patch.key`.

### F5 (accept, state it) What the catalog read tells a company about others

- It reads only names and types of columns of tables the change itself names, in one query, on the company's own runtime login. Bounded: at most 1 + 98 table names per added record type, 100 members per change.
- What comes back to the author: the number chosen, and the "used too many times" sentence. `amount_3` instead of `amount_2` says someone, somewhere, staged `amount_2`. No label, value, company or count beyond that. With F1 unfixed it says more: `notes_7` means six companies have a "Notes" field. After F1 and F2 this is the same order of leak as today's refusal ("another label"), which already reveals that the name is taken.
- Not read: partitioned tables (`relkind = 'r'` only, `label-key-choice.ts:61`). A label on such a table falls back to today's refusal. Fine, but say so in the record.

### F6 (tests) Claims with no proof

- Record type keying never passes through `#draft`, stored bytes, the staff path or approval: the shared test calls the rule function directly and stages `custom_vehicle_2` by hand. The record admits this; the brief asked for it.
- The race (catalog read at draft, storage prepared later) and "two companies choose the same number" have no test.
- Upgrade and undo with a keyed change: unit only (`label-key.test.ts:185`), never on PostgreSQL.
- `catalog-read-decides-across-companies` proves the query matters; no control proves the comparison at line 162.

## Answers to the six questions

1. **Attach to storage that held records, or strand a live field?** No path found that writes into another company's rows, or changes a column or table that exists: the rule only picks names that do not exist when it reads, and a live field of the same company is never keyed (`label-key.ts:120`, with a control). One thing to be plain about: an identity of the **same type** has always been attached to the existing column, also one that held this company's values before a rollback. That is today's behaviour, the packet adds no new case of it, and F2's fix would extend the same rule to numbered columns. A member sent **with** a key skips the catalog read altogether (`label-key.ts`, the `member.key === undefined` tests): the key is only checked for its form, and the materializer decides at prepare as for any identity. The race: the read is unlocked and can be stale by the time storage is prepared. If another company has since staged the same number with another type, prepare refuses (`INERT_STORAGE_CONFLICT` or `LIVE_SET_SHAPE_CONFLICT`, shown to staff as `STORAGE_REFUSED`); sending the unkeyed change again reads the catalog again and takes the next number. If both chose the same number with the same type, they share the column like any same-named field today, rows separated by company. This is inferred from the materializer as I reviewed it at `4dcb3e015`; it is untested here. Stranding: with F1, case 4 above leaves a rolled-back text field's values in a column no screen reads.
2. **Key in the stored bytes?** Yes. The second `prepare` in `#draft` records the keyed change; the payload and its digest are made from it, the staff test reads `key: 'amount_2'` back from the stored patch. The worker, replay, upgrade and undo read stored patches and never run the rule (it is only in `#draft`). A change without a key: the field is optional and absent from the canonical bytes; the unit test compares bytes. `addField` was already a strict object, so old stored patches still parse. Caveat: F2's replay after prepare.
3. **Leak and bound:** F5.
4. **Every drafting path:** the three callers of `#draft` (`customization-service.ts:2504` in-app AI guided choices, `:2961` API and form, `:3043` staff preview) are the only ones, and the rule sits inside it after sharing choices are resolved, so they all meet it. A caller that sends its own key is not checked against the catalog (answer 1). Document sets, publish sets with more than the one member, and sharing: F4. Date-time, address and file fields, lines, links and choice options carry their own IDs and are not covered: they get today's refusal. Upgrades replay stored bytes. Imports: I found no import path that drafts fields outside `#draft`; not exhaustively read.
5. **Things found by label or identity:** stored references (filters, views, reports, posting rules, approval limits) hold IDs as far as I know from earlier packets (posting lines are pinned to the field ID, `compiler/src/document-posting-admission.ts:602`; the others not re-read here), and a keyed field's option IDs and list column follow its key (`apply/field.ts:187-192`, `apply/choice.ts:67`). Two live fields with one label on a record are still refused (control `live-label-still-refused`), so a lookup by label finds one field. The wrong-or-missing cases are the builders in F4. Not read line by line: import mapping and the AI's by-name references.
6. **Tests, controls, STORAGE-RETIRE-2:** the eight controls each change the line they name, but miss F1 and line 162 (see F1, F6). STORAGE-RETIRE-2's rules are untouched in code: the packet changes no materializer line, only moves three test tags. In effect, F1 and F2 feed the shared tables many more abandoned columns than that packet assumed.

## To land

1. F1 fix with its four tests and the control.
2. F2 fix, or an explicit ruling that numbers may be used up.
3. F3: coordinator ruling recorded in the packet record.
4. F4: one plain refusal, and `priced-record.ts:151`.
5. Record: add the partitioned-table limit and the untested race.
6. Open the pull request. I found none under `arpabove/arp` for this head, and the record lists full CI as not verified.

Only inferred, not shown by a test or by reading every line: F1 itself is by reading (two pinned spellings and a raw comparison; nothing was run); F1 case 4; the race outcome in answer 1; refusal wording in F4 beyond the line-table example; that filters, views, reports and approval limits hold IDs; that no import path bypasses `#draft`; undo of a keyed change on PostgreSQL.

## Round 2 (aa2f41a42)

Confirm round, read-only (`git show` / `git diff` / `git grep` in `~/2rain-fix242`). Nothing was run: no tests, controls, container or pnpm. Read: the fix brief (`origin/claude/lane-briefs:lane-briefs/FIELD-ID-CHOICE-1-fix.md`), the code delta `dc3e3f79c..aa2f41a42` (8 commits, 19 files), the new staff test, the catalog-type test, the unit-test and manifest diffs, and the record.

**Verdict: ACCEPT.** Every must-fix is fixed as ruled, each with a test and a control that mutates the line it names. What is left is minor and listed under "Notes".

### 1. F1: one normaliser, a table test over every type — fixed
- `module-storage-materializer.ts:6804` exports `catalogType`. `label-key-choice.ts:46` (`catalogEntities`) is the only caller in the rule, applied to both candidate and live (`:122`, `:140`) and to each numbered compile (`:126`). There is no second spelling table.
- `test/postgres/label-key-catalog-type.test.ts` creates one real column for each type and reads it back with `format_type`. The types are: every row of `POSTGRESQL_FIELD_TYPE_TABLE` with several bounds, every date-time component (new export `DATE_TIME_COMPONENT_POSTGRESQL_TYPES`, `storage.ts:3674`), and every column of the compiled fixture. It compares them through `catalogEntities` itself. Control `catalog-type-normalised` drops the normaliser. It must red this test, the shared test and the staff purchase-set redraft.
- Can a type still differ only by spelling? By reading, no. I listed every type the compiler emits: the `postgresqlTypeFor` switch (`storage.ts:3586`), the literals at `:459`, `:480` and `:3639-3660`, and the `'uuid'` override at `:862`. All are already in the catalog's spelling except `varchar(n)`, which `catalogType` maps. A future new type would red the table test because the test iterates the compiler's own table. Inferred: that the test passes. It was not run.

### 2. F2: numbered same-type reuse — fixed
- Fields: `label-key.ts:172-176` skips a numbered column only when it exists with another type, so a same-type `amount_2` is taken. The staff test (`staff-label-key-review.test.ts`, F2 block) covers three cases. Replay after prepare gives the same patch and `reused`. A lapse and redraft gives `amount_2` again, with no `amount_3` column. The abandoned text `amount` column keeps `character varying(240)`. `field-id-choice-shared.test.ts` covers a second company sharing `amount_2`. Control: `numbered-same-type-shared`.
- Record types: the lane chose to compile. When a numbered table exists, `chooseLabelKeys` returns `compile` (`label-key.ts:207-217`). The caller compiles the change under that number (`label-key-choice.ts:120` loop; `customization-service.ts:3204` `prepareOnce` caches by bytes, so the compile that is kept is not repeated) and compares with `otherType`. The ordinary case costs the same as before: no numbered table means no extra compile, and an abandoned `vehicle_2` means one compile, which is then stored. Controls: `numbered-table-same-shape-taken` and `numbered-table-compared-before-taken`.
- Limit arithmetic: not quite stated. The record says "the ordinary case is one compile as before" but gives no worst case. The worst case is 1 + k compiles per draft, where k is the number of existing numbered tables of another shape, up to 98. That only happens after many abandoned other-shape drafts of one label. Add one line to Limits. This does not block.

### 3. F4: one plain refusal — fixed
- `label-key.ts:161` (field) and `:196` (record type) return `twoSteps` before any number is chosen and before the second compile. `customization-service.ts:3230` returns `CUSTOMIZE_LABEL_KEY_TWO_STEPS` with `labelKeyTwoStepsSentence`, which names the label and says "choose another name, or make the change in two steps". Because the change is never compiled again, no member's own sentence can come first. The Builder save shows it on the page (`staff-field-preview.ts:1004`, `surface-runtime.ts:2610`).
- `apply/priced-record.ts:153` uses `patch.key`. Control `priced-record-uses-key` names the real red.
- Staff-path tests deep-equal the refusal object for three cases: Vehicle plus a line table, Vehicle plus a link, and Vehicle plus a field on the Vehicle record type. A purchase document set named "Vehicle" saved from the Builder form shows the sentence. Vehicle alone stores `key: vehicle_2`.
- About "a shared record type": the lane tested a second member addressed to the keyed record type. It did not test the sharing resolver (`record-type-reuse.ts`, which looks up by label). Follow-up 2 in the record states that the sharing builder is not taught keys. By reading, a later reuse of a live `vehicle_2` by label resolves to `custom_vehicle`. If that adds a new record type, it is refused by `CUSTOMIZE_RECORD_TYPE_EXISTS` (`apply/record-type.ts:47-52`, compared by label) or by `twoSteps`. So it is refused, not attached wrongly. Inferred, not tested.

### 4. Other-typed data, stranded live data, race — none found
- A field number is taken only if its column is absent or present with the candidate's type (`:172-176`). A record-type number is taken only if its table is absent or has no column of another type than the record type compiled under that number (`:207-217`). A live identity of this company is never keyed (`held`, and `declaredIds` excludes live numbered IDs; controls `live-column-never-rekeyed` and `live-label-still-refused`). Nothing is retyped, dropped or renamed. The staff test asserts the abandoned column's type is unchanged.
- The race is unchanged from round 1 (unlocked read, and the materializer refuses at prepare if storage of another type appeared in between). It is still untested, and the record lists it under Not verified.
- Fails closed: for a field with several columns of different types, `columns.some(...)` at `:174` would skip every number and end in the "used too many times" sentence. I found no such field in the covered kinds; date-time and address fields carry their own IDs.

### 5. Purchase and sale sets after a lapse — tested
The staff test sends both Builder sets for review, prepares them and lets them lapse. It then drafts them again and asserts there is no `"key"` in the stored bytes and that the bytes are identical to the first draft. This is the brief's test. The `catalog-type-normalised` control is declared to red it with "expected a saved purchase again".

### 6. Controls and weakening — genuine; nothing weakened
- 9 new or restated controls. Each mutates the line its claim names and declares a specific message. I did not run them; their reds are the lane's claim.
- Three round-1 controls were restated from "of any type" to "of another type". They are `never-choose-existing-column`, `never-choose-existing-table` and the old `held` mutation, now `live-column-never-rekeyed` on the new line. Two unit tests were rewritten: "a numbered identity also taken is skipped" and the set with other members, which now expects `twoSteps`. These follow the F2 and F4 rulings and loosen nothing beyond them. No other assertion was removed. The `staff-same-label-other-type.test.ts` change is only its shard tag (172 → 173).

### Notes (non-blocking)
- `twoSteps` fires for any change with more than one member (`:161`, `:196`), also when the others are unrelated, for example two independent fields. The sentence "the other parts of this change cannot use yet" is then slightly off. This is not a regression: before the packet the same change was refused at prepare.
- `two-steps-field` is killed only by a unit test. No staff-path field-with-siblings case exists.
- The record-claim head is `3ab8ea989`, not `aa2f41a42`, because `aa2f41a42` is the record commit itself. Acceptable.
- Not verified, as the record says: full CI (no PR, by ruling), the race, and upgrade and undo of a keyed change on PostgreSQL.

===== REVIEW TIME-ZONE-DATA-1.r2 =====
VERDICT: ACCEPT fe6f7e6afebb403f425766eef90b776beeda4818

# TIME-ZONE-DATA-1, re-review (confirm round on the round-2 fixes)

- **Subject:** `origin/packet/TIME-ZONE-DATA-1` at `fe6f7e6afebb403f425766eef90b776beeda4818`.
- **Fix delta:** `0966c049d..fe6f7e6af`, 4 commits, 12 files. The record-claim head is `731508ba3`, the last code commit. `fe6f7e6af` changes only the record, the same convention as earlier rounds.
- **Packet base:** `d6ab00f76`, on `claude/batch-249`. `origin/main` (`445dcc0cf`) is an ancestor of the packet.
- **Method:** read-only, using `git show`, `git diff`, `git grep` and `git merge-tree` in `~/2rain-fix242`.
- **One local probe.** I extracted `zone-data/icu` with `git archive` into `/tmp/claude-1000/tzd-r2-1402621/data`; `sha256sum -c` was OK for all four files. I then ran the laptop's Node 22.22.2 on that data with my own script. The script re-implements `CivilCalendar.resolveBoundary` line for line; it does not run repository code.
- **Not run:** no pnpm, no tests, no container.

ACCEPT means I found no silent defect of medium severity or higher. Everything open from round 2 (B1-B3 and the two comments) is fixed, and each fix has a genuine control where the brief asked for one. The round-1 items stay closed at the tip.

## What I measured

Laptop Node 22.22.2. Fold = 2026-11-02 01:30 minus one civil day. Gap = 2026-03-09 02:30 minus one civil day.

| Case | Vendored 2026f | Built-in 2025c |
| --- | --- | --- |
| Denver fold: offsets 2 days before / after | -6 / -7 | -6 / -7 |
| Denver fold: `Math.min` (correct) / `Math.max` (mutant) | 07:30Z / **08:30Z** | 07:30Z / 08:30Z |
| Edmonton fold (the old test): offsets, min / max | -6 / -6, 07:30Z / 07:30Z (**mutant survives**) | -6 / -7, 07:30Z / 08:30Z |
| Edmonton gap 2026-03-08 02:30: offsets, correct / gap mutant | -7 / -6, 09:00Z / 09:30Z | same |
| 2026-11-17T05:30Z in Edmonton | 2026-11-16 23:30 | 22:30 |
| 2026-12-01T01:00Z / 2026-12-31T01:00Z in Edmonton | Nov 30 19:00 / Dec 30 19:00 | 18:00 / 18:00 |

So round 2's B1 diagnosis was right: on 2026f the Edmonton fold control survived. The Denver fold kills it on either data set. The two rewritten comments now state the right local times.

## Per-finding table (file:line at fe6f7e6af)

| Finding | Status | Where / why |
| --- | --- | --- |
| R1 staff server unguarded | fixed (stays) | `apps/api/src/staff-main.ts:70`: `refuseStaleNodeZoneData()` is the first statement of `main()`, so it covers every mode. `:58-65` `databaseSetting` checks each database URL once (11 call sites). `:682` prints the refusal as a plain sentence. `apps/api/src/pilot-composition-root.ts:87` checks before any pool opens. |
| R1 other entries and CLIs | fixed (stays) | `main.ts:23`, `measure-page.ts:33`, `agent-cli.ts:42,91`, `scripts/customize-cli.ts:53,74`, `receipt-sealer.ts:563,570`, `scripts/fake-hosted-card.ts:32,42`, `postgres-provider/src/migrate.ts:12,19`, `web/src/demo-server.ts:9`, `web/observability/server.ts:12`. |
| R1 scripts lack the variable | fixed (stays) | `apps/api/package.json:7,10,11`; root `package.json:23,25,27,29,34-39`; `apps/web/package.json:16`; `scripts/run-suite.sh:20`. Pinned by `test/unit/zone-data-entries.test.ts:216`. |
| R1 staff-signin.md silent | fixed (stays) | `docs/operations/staff-signin.md:42-57`. |
| R1.4 / R2 nothing fails if unplugged | fixed (stays) | 17 controls, one per call site. `readiness.ts:44` returns what it measured; the control `zone-readiness-runs-guard` replaces that with a constant. |
| R1.4 entry list claimed more than it checked | fixed (stays) | `zone-data-entries.test.ts:27-108,182-214`: entries are found from scripts, `dist/` names and signal handlers. I re-read the 6 exemptions and 2 PART_OF entries: none converts a time. |
| L1-L6 | fixed (stays) | As round 2 found. The delta touches none of them. |
| **B1** COMMS-1 fold control false on 2026f | **fixed** | `test/unit/reminder-deadline.test.ts:24-41`: the fold is now `America/Denver`; the gap stays Edmonton. `reminder-deadline.ts:57` builds the calendar from `anchor.zone`, so the override reaches `resolveBoundary`. `test/evidence/COMMS-1-deadlines.expected-red.json:193,198,211,216`: `name` and `namePattern` follow the new title, and the old title appears nowhere in the tree. Both controls now kill: gap 09:30Z ≠ 09:00Z, fold 08:30Z ≠ 07:30Z (measured above). The record reports COMMS-1 12/12 red and restored. |
| **B2** README route fails at step 1 | **fixed** | `zone-data/README.md:54-56`: `docker start <container>` comes before the dump. `main.ts` creates the container without `--rm`, so `docker start` works. `dev:stop` only stops the container (`dev-container-cli.ts:22`), so the `docker rm` that follows still has something to remove. The host-PostgreSQL clause is at `README.md:67-68`, `staff-signin.md:54-55` and `zone-data-guard.ts:35`. The test is `zone-data-guard.test.ts:178-195`; control `zone-readme-start-before-dump` (manifest `:299-315`) is genuine, because removing the step leaves the test with no start index. |
| **B3** `pnpm dev` wraps the refusal in a stack | **fixed** | `apps/api/src/main.ts:96-102` writes `error.message` alone for a `ZoneDataOutOfDate`. It is the same class that `composition-root.ts:165` throws: both import it through `zone-data-guard.ts`, which re-exports `runtime/src/zone-data-node.ts:90`. The test is `zone-data-entries.test.ts:372-388`: `main.ts` runs on an unmanaged URL with the stub pg, and stderr must be exactly the sentence (anchored `^…$`) with exit 1. Control `zone-dev-plain-refusal` (manifest `:281-297`) is genuine: with `false` the stderr is `COMPOSED_APPLICATION_START_FAILED ZoneDataOutOfDate: …` plus the stack, which the regex rejects and the declared `expected` text matches. DOCS-1's control on `main.ts` targets other text (`:71-72`) and still applies. |
| Stale comments | **fixed** | `test/agent/operations-agent.test.ts:240-241` (23:30, UTC-6); `test/compiler/report-analysis.test.ts:751,798-799` (19:00 at UTC-6). Comments only; no value changed. |

## The questions

**1. Does anything that formats or computes a company's civil date still run on old data silently?** No, not in a supported setup.
- **Every product entry** checks its Node data first. Each one is started without the variable, and also with a mistyped directory (`zone-data-entries.test.ts:296-337`). Each must print exactly the sentence and exit 1. So a missing or mistyped directory is a loud refusal, not a fallback.
- **Staff supervisor children** inherit the parent's environment and working directory (`staff-services.ts:173-185,208-212`), so the relative path resolves the same. Each child is a `staff-main` mode, which checks again on its own.
- **The customization sandbox** (`packages/customization/src/sandbox.ts:263`, with an environment holding only the wall-clock setting) runs on 2025c. I traced its import graph again. The compiler reaches only `canonicalZone()`, through `billing-role-sources.ts:152,184`; that is name canonicalisation, never an offset. It uses `workflow-schedule.ts` only for `scheduleFieldContract` and `scheduleOffsetRefusal`, not for `localWallInstant`. No instant or civil date it returns depends on zone data.
- **The PDF check** (`document-content.ts:250`, `env: {}`) returns only an exit code.
- **Worker threads** share their process's data.
- **Staff database URLs that are not checked separately:** `STAFF_WORKER_RUNTIME_*`, `MATERIALIZER_*`, `MODULE_RUNTIME_*`, `WORKFLOW_WORKER_*` and `APPROVAL_*` (`staff-main.ts:224-231,362,530`). `staff-signin.md:22-24,104-108` describes them as logins on the same server as a URL that is checked, and PostgreSQL's zone data belongs to the server. Low; not a supported split.

**2. Does the guard refuse loudly at start?** Yes. The Node half refuses a label older than 2026c and any probe mismatch. The PostgreSQL half refuses a probe mismatch or an unknown zone. Both print one sentence and exit 1, and on `pnpm dev` that is now true without the stack as well.

**3. Can the fix post or store a wrong date or amount, or weaken a test, control or limit?** No.
- **`main.ts`:** the change touches only what is written to stderr. The exit code (`shutdown(1)`) and the cleanup order are unchanged.
- **The sentence:** it gained a clause. Both exact-sentence tests were updated to the full new text, and they stay anchored and exact.
- **The reminder test:** it keeps both assertions on the same code path. Edmonton no longer has a fold, so there is no Edmonton fold to prove; the Edmonton side of that question is covered at `zone-data-guard.test.ts:197`.
- **Limits:** no timeout, budget or limit changed.

**4. Are the controls genuine?** Yes. I checked the two new ones and the two re-pointed COMMS-1 ones: each mutation removes exactly the protection it names, and the named test fails for the declared reason.

## New defects (instructions to a fix lane)

None at medium or higher. Two low ones, optional:

- **L-a** `zone-data/README.md:54-58`. Scenario: the operator runs `docker start` and then `docker exec … pg_dumpall` straight away. PostgreSQL is still starting, so the dump fails with "the database system is starting up". It is loud and a retry works. Fix if touched again: add "wait until `docker exec <container> pg_isready -U postgres` answers" between steps 1 and 2.
- **L-b** `test/unit/zone-data-entries.test.ts:352-370`. The database-half test drives only the `decisions` mode. If a merge drops `databaseSetting` from the contact or identity pools, the Node check still runs but no test reds; see integration note 1. Fix (optional): one more stale-database start in `identity` mode.

## Integration notes (joining batch 249 / 250)

Trial merges (`git merge-tree`, no refs written):
- `claude/batch-249` (`912e74284`, 52 commits past the base) conflicts in `apps/api/src/staff-main.ts`, `apps/api/src/pilot-composition-root.ts`, `package.json` and `test/helpers/reachability-producers.ts`.
- `BATCH-250A` (`5100b86f2`) conflicts in `package.json`, `reachability-producers.ts` and `apps/web/test/browser/message-catalog.spec.ts`. The `message-catalog.spec.ts` conflict comes from the base commits, as round 1 noted.
- `BATCH-250B` (`7a754fc1c`) and `250C` (`2d741e863`) conflict only in `package.json` and `reachability-producers.ts`.

1. **The `staff-main.ts` conflict sits on the guard lines.** `claude/batch-249` wraps the contact and identity pools in `survivePoolClientErrors(...)`, still with `setting(...)`. Taking that side silently drops this packet's database check for those two modes. Resolve to both:
   ```ts
   const reader = survivePoolClientErrors(
     new pg.Pool({
       connectionString: await databaseSetting('CONTACT_READER_DATABASE_URL'),
       max: 4,
       statement_timeout: 10000,
     }),
   );
   // …
   const pool = survivePoolClientErrors(
     new pg.Pool({
       connectionString: await databaseSetting('STAFF_IDENTITY_DATABASE_URL'),
       max: 6,
     }),
   );
   ```
   Check: `git grep -c "await databaseSetting(" apps/api/src/staff-main.ts` must print **13**. The tip has 11; the two conflict hunks hold the other two.
2. **The `pilot-composition-root.ts` conflict is the import line only.** Keep both: `survivePoolClientErrors` from `@north-star/postgres-provider/pool-client-errors` and `assertZoneDataCurrentAt` from `../../../packages/postgres-provider/src/zone-data-guard.js`. The `await assertZoneDataCurrentAt(options.runtimeDatabaseUrl);` line merges cleanly and must stay before the first `new pg.Pool`; the entry test at `zone-data-entries.test.ts:209-213` and the control `zone-staff-erp-start-guard` hold it.
3. **`package.json` and `reachability-producers.ts`.** Resolve the producer list by hand as a union in producer order, then run `regen-shared`; never append to the script by hand. Afterwards run `regen-shared --check`, and `git grep 57c72fd2`, which must find nothing (the old image digest).
4. **Scan of the four batch diffs.**
   - No new entry, spawn, fork, worker or signal handler.
   - No added test line with an Edmonton or Vancouver instant from November to March, and no old offset (`-07:00`, `-08:00`, `-25200`, `-28800`, MST, PST).
   - 250B's `staff-issued-invoice` helper reads "today in Edmonton" through Intl. That agrees with PostgreSQL once both are on 2026f.
   - **Limit of the scan:** it needs the zone and the date on one line. The composed app defaults to Edmonton (`composition-root.ts:150`), so a test that asserts a winter instant without naming the zone would not show up. Any such miss reds loudly on the joined run; treat it as this packet's.
5. **For the batch's full run.**
   - This packet's and COMMS-1's manifests both changed, so evidence.yml runs both sets: 17 and 12 controls.
   - The lane did not re-run `test:architecture` or the PostgreSQL files this round. No PostgreSQL file was touched.
   - The new image's schema snapshot and collation are still proven only by the orchestrator's laptop measurement and the full run.

## Not checked

- Nothing was run except the Node probe above. The gate counts are as the record reports them.
- The vendored files against unicode-org, and the image contents: the orchestrator measured these.
- Whether the full GitHub run is green.

## For the owner, in plain words

The three small things from last time are fixed:
- The old safety test now uses Denver, which still changes its clocks, and I confirmed it catches the mistake it is meant to catch.
- The README's backup steps start the stopped database first.
- When the demo refuses old time-zone data, it prints one plain sentence.

Nothing I found would store a wrong time or date. One care point at merge: two lines in the staff server conflict with batch 249. Whoever joins them must keep both changes, and this note gives the exact merged text. Recommendation: land it with the batch.

