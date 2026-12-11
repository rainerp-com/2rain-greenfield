VERDICT: FIX
(No way was found to post wrong money, post twice, cross a company or tenant, or widen a grant. FIX is for one false record
claim, three missing tests/controls on new money paths, and two number collisions with ME-3a, which lands first.)

Read of origin/packet/ACCT-DOC-CORE @ 5f59e9bb7 (code head bcbfba7dd) against merge-base 5ea65f0fd (origin/packet/TRAIN-3 tip
f94f9fa14 adds only .gitleaksignore and its own record; no overlap). 26 files, +2087/-96. Also read: the packet record, the
ACCT-DOC-POSTING design read and ruling (ec3ea790), the BILL-CLAIM design read and ruling (origin/packet/BILL-CLAIM-DESIGN),
M/0076, 0083, 0093, 0094, 0102, 0103, 0105, 0117 where 0141 touches them, origin/main c42d0f106, and the heads of ME-3a
(03e2c698c), REVERSE-1 (1ec402ba7), FX-1 (372fc6d28). Read-only. NOTHING WAS RUN: no unit, PostgreSQL, control or compile
gate was re-executed; the record's gate figures are taken as stated.
P/ = packages/postgres-provider/src/, C/ = packages/canonical-model/src/, M/ = db/migrations/.

FINDINGS

1. Migration number and reader rung both collide with ME-3a, which is ahead in the writer order. [integration blocker]
   M/0149_open_item_issue_apply.sql (whole file); C/open-item.ts:72 `ISSUE_APPLY_OPERATION_READER = 109`.
   ME-3a @ 03e2c698c ships M/0141_ledger_dimensions.sql and C/ledger-dimension.ts:4 `LEDGER_DIMENSION_OPERATION_READER = 109`.
   REVERSE-1 and FX-1 also hold a 0141. The record (line 5) says the migration is "renumbered at integration" but says
   nothing about the rung.
   Failing example: merge ME-3a then CORE as-is: two 0141 files, and two contracts on rung 109, so a runtime that only
   knows ledger dimensions reports 109 and is accepted for a release declaring issue-with-application.
   Fix: at integration take the next free migration number and rung 110. The rename must also move: the 11 control
   entries that name 0141 (2 in ACCT-DOC-CORE.expected-red.json, 3 in G12-DOCUMENT-POST-s1, 2 in G12-S2-TAXED-POST, 2 in
   G12-S3-PAYABLES, 1 each in X2-POSTING-WORKFLOWS and X22-S1A-GATES; grep for them, do not trust this count), CLASSIFIED in
   test/architecture/expected-red-live-target.test.ts:811, db/schema.snapshot.json, the X35 header comment, the record,
   and the unit test's "requires version 109". ME-3a and REVERSE-1 edit the same manifests (G12-DOCUMENT-POST-s1,
   X22-S1A-GATES, X2-POSTING-WORKFLOWS): keep each entry's own retarget; a both-sides resolution will rot a control.

2. Record claim is false and the decision is untested: a zero-total issue-with-application does not refuse
   `openItem.amountInvalid`. [claim not true in code]
   docs/execution/packets/ACCT-DOC-CORE.md:35; P/open-item-capability-executor.ts:1553, :1754, :1784.
   #issue stores a zero total as `settled` (:1553). #apply then tests the source is open or partly settled (:1754) before
   it reaches the amount test (:1784), so the refusal is `openItem.sourceNotOpen`. Neither name appears in
   test/postgres/open-item-issue-apply.test.ts or test/unit/open-item-issue-apply.test.ts.
   Failing example: a 0.00 receipt confirmed through the combined operation refuses `openItem.sourceNotOpen`; any caller
   or message map keyed on the recorded name misses it, and nothing proves the issue (number drawn, zeroTotal
   disposition) rolled back.
   Fix: add the case to both directions (assert the refusal name, zero entries, no disposition, number counter not
   moved, receipt still draft at revision 1) and correct the record line. If `amountInvalid` is the wanted name, refuse
   on a zero total in #issueApply before #issue.

3. "One grant per leg" and the new runtime-callable function have no negative test and no control. [missing reds]
   M/0141:39-68 (`platform.open_item_consume_leg`, SECURITY DEFINER, EXECUTE to north_star_runtime), M/0141:89-92
   (`openItemPost.legMissing`); test/postgres/open-item-issue-apply.test.ts:493.
   The only test that can reach `legMissing` accepts `missingDisposition|legMissing`, and `missingDisposition` always
   fires first (verify_post raises at M/0141:119-120 before it calls verify_legs at :132). So the legMissing branch and
   every refusal inside consume_leg (lead not consumed in this transaction, lead of another capability or operation,
   another person, another input, spent, expired) are unexercised. The control `acct-doc-core-one-end-alone` mutates only
   `applicationMissing`.
   Failing example (would pass every gate today): delete lines :89-92, or drop the `consumed_xact` test at :46. An issue
   leg then commits with its application under one grant, or an apply grant attested for one confirmation is consumed
   under another transaction's lead; no test goes red.
   Fix: (a) a test that calls platform.open_item_consume_leg directly as the runtime role with: no lead, a lead consumed
   in an earlier transaction, a lead for the source's plain issue operation, a different principal; each
   `openItem.approvalRequired`. (b) a control that removes the executor's consume_leg call (P/:697-711) declared to red
   with `openItemPost.legMissing` on the first test of each direction; keep bound parameters referenced.

4. The stock-bill guard fails open on an unset flag and is proven in one direction only. [known gap; fix is owed work]
   M/0141:160 (`to_jsonb(l)->$11`), :202-207 (`l->'stock' = 'true'::jsonb`); test file :640 (payable only).
   A line whose yes/no flag is NULL or false is not a stock line, whatever item it carries. The record (line 39) says the
   guard applies in both directions; the receivable bench declares the flag (:347) and never tests it.
   Failing example: enrolled company, bill line for a stocked item, flag left unticked, counter Expense: posts to
   expense. This is exactly BILL-CLAIM design-read finding "CORE's guard does not fail closed" and is closed by its
   amendment 1 (section A below), accepted pre-tenant by its amendment 12. A first stock-accounting tenant before that
   lands is a STOP.
   Fix in this packet: add the receivable case to the stock test, and one assertion that an unset flag posts (so the
   limit is pinned and the amendment lane has a test to flip). Say the limit in the record.

5. The commit check does not tie the application to what the person confirmed. [hardening, small]
   M/0141:73-111 (`open_item_verify_legs`).
   It checks both legs share a transaction and record, and that a live application for the stored total exists from this
   source to the apply leg's target. The apply leg's input is built by the executor (P/:626-637), not by the person; the
   person's own confirmed target and application ID sit in the issue leg's input at `arguments.application` and are
   never compared.
   Failing example: an executor fault (or a future caller) that builds the leg for target B while the person confirmed
   target A commits; SQL sees nothing wrong.
   Fix: in verify_legs add `issue.input#>>'{arguments,application,target}' = line->>'target'` and the same for
   `applicationId`; refuse `openItemPost.applicationMissing`.

6. New lock ordering: the journal writer's locks are taken before the target row. [liveness only]
   P/:1395-1418. #issueApply runs #post (the writer updates platform.ledger_entry_counters, M/0103:158, held to commit)
   and only then #apply locks the target (:1737-1741). A plain issue or void locks its item row first and the writer
   second. The record's "apply's lock order holds" (line 30) is true for rows only.
   Failing example: a combined confirmation names a target that is a draft being issued at that moment (or belongs to
   another counterparty and is being voided). Each side holds what the other wants; PostgreSQL aborts one, possibly the
   valid issue. No money effect; the combined call would have refused anyway.
   Fix: lock source and target in apply's sorted order (and check the target is live and same-party) before #post, or
   state the ordering and add it to the lock-order note.

7. The combined operation records a move it does not declare. [low]
   C/engine-transition-moves.ts:94-105 declares the source's moves as draft->open and open->settled; P/:771 `netMoves`
   records draft->settled. Harmless today because the source's own issue declares draft->settled for the same record
   type, so workflow trigger admission is the same union. No test pins the combined operation's declared moves.
   Fix: declare ['draft','settled'] for the source (it can never end open) and add it to the workflow-triggers pin, or
   say in the record why the step edges are declared.

8. Claim 6 overstates "the deferred check reads nothing new". [wording]
   docs/execution/packets/ACCT-DOC-CORE.md:24; M/0141:79-82. verify_legs loads the operation-catalog projection on every
   consumed issue or apply grant of every release before it can return. Behaviour for undeclared releases is unchanged;
   an issue grant's commit did not read the catalog before. Fix: correct the sentence, or return early on a cheap test.

9. The run-time direction recheck skips the combined binding. [low]
   P/:459-466 tests `apply/v1` and `unapply/v1` only; the combined binding's apply leg relies on the compiler alone
   (C/open-item.ts bindOpenItems). Fix: include `isOpenItemIssueApply(binding)` with `binding.apply`.

10. Two controls red on a refusal name, not on the harm the design read asked for. [note]
    test/evidence/ACCT-DOC-CORE.expected-red.json: `acct-doc-core-replay` breaks the trust idempotency key and reds on
    `openItem.recordChanged` (the grant and revision checks stop the second entry, so "a replay makes a second entry"
    is never observed); `acct-doc-core-zero-total-void` reds on `openItem.notOpen`, not on "leaves its quantities
    claimed". Both tests do assert the stored facts when green. Acceptable; if a stronger zero-void red is wanted, mutate
    the `open_item_mark_supplied(...,NULL)` call in #void and expect the test's own message.

CHECKED AND FOUND SOUND
- The four replaced bodies differ from their latest predecessors only by the intended lines (diffed): binding CASE and
  WHERE arm; one PERFORM in verify_post; the `stock` key in facts (absent, not null, when undeclared, so plan digests are
  unchanged); the guard block in the plan. SECURITY DEFINER, search_path and ACLs are preserved; verify_legs is revoked
  from PUBLIC with no grant; consume_leg is granted to the runtime role only.
- Money: no new arithmetic. The applied amount is the confirmed total, compared in bigint minor units against the stored
  and assessed total (P/:1470, :1516) and again as numeric at commit (M/0141:98-109). One writer call per transaction; the
  application writes no entry. Test asserts 400 minor units Dr/Cr, mirrored for payable, balance 6.00 left on 10.00.
- Closed period, over-application, company wall, void mirror, replay re-run on the combined path (test :508-580).
  Tenant and environment come from the trusted context in every new statement. The card funding guard (M/0117:463) still
  resolves the issue leg. `unpostedEnd` still refuses a posted receipt against an unposted target.
- Opt-in: verified in the SQL and in the binder; `prepareIssueReview` refuses the combined binding (P/:1183), so no door
  confirms it until S1 builds the review screen (as the record says).
- No secret-shaped literal was added to any test or helper (scan of added lines hit only import paths).
- Scope: nothing beyond the packet; X35 is a pinned docs file as amendment 1 asks.

A. BILL-CLAIM AMENDMENT 1: ABSENT (owed, not this packet's defect)
The ruling gives it to a follow-up lane on this branch once CORE reports BUILT. Present: only the flag
`counterRole.stockLineFieldId` (C/open-item-schema.ts:74-79) and an inline predicate (M/0141:202-207). There is no
`stockLines` member in packages/ or db/ (the fixture option of that name is a test switch) and no shared SQL function.
Must be added:
 1. One declaration member beside the flag: `stockLines { itemFieldId, quantityFieldId, receiptLink }` in
    C/open-item-schema.ts and the compiled posting binding in C/open-item.ts, with binder checks (fields and link are
    the item's own lines') and an older-reader refusal by name. No second flag.
 2. One shared SQL function, e.g. north_star_internal.open_item_stock_line(...): in an enrolled company a line is stock
    if the flag is true OR its receipt link is set OR its item has a movement in that company OR its item is not
    declared non-stock; a line with no item is not a stock line (BILL-CLAIM amendment 20).
 3. open_item_post_facts carries the item and receipt link per line (key absent when undeclared); open_item_post_plan's
    guard at M/0141:202-207 calls the function instead of `l->'stock' = 'true'`. Same refusal code
    `openItemPost.stockLineExpense`; BC's admission calls the same function.
 4. Proof: undeclared releases keep byte-identical plan digests, receipts and refusals; a red for "stocked item on an
    unflagged line posts to expense" (R5).
Ownership conflict to rule: BILL-CLAIM amendments 10 and 12 put the declaration in BC-1a and the function, refusal and R5
in BC-1b; the ruling's last paragraph sends "amendment 1 to CORE". Recommended: the CORE follow-up lane does 1-4 in a new
migration that copies facts/plan from this one, and BC-1b only calls the function. Either way it is the next replacement
of open_item_post_facts and open_item_post_plan and must copy CORE's bodies, never 0103's.

B. LEDGER FUNCTION BODIES THIS PACKET REPLACES
It replaces NO ledger_* function: not ledger_write_entry, not ledger_manual_plan, not platform.open_item_post. It is
outside the ledger_write_entry queue; its place in the order matters only for the migration number, the reader rung and
the shared control manifests (finding 1).
CREATE OR REPLACE (each copied from the latest body on base and on main):
 - north_star_internal.open_item_post_binding(uuid,text,text)        from M/0083
 - north_star_internal.open_item_verify_post()  (trigger)            from M/0083
 - north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid)   from M/0093
 - north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) from M/0103 (earlier bodies in 0093, 0094)
New: platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text);
     north_star_internal.open_item_verify_legs(platform.open_item_approval_grants).
Neighbours checked: ME-3a replaces ledger_write_entry, ledger_manual_plan, ledger_document_binding; REVERSE-1 replaces
ledger_write_entry, ledger_manual_plan, platform.ledger_apply_document_post, ledger_append_only; FX-1 replaces
ledger_write_entry, ledger_append_only. None of the three touches the four open_item_* functions above or
open-item-capability-executor.ts, so CORE reverts nothing of theirs and they revert nothing of CORE's. Every later packet
that replaces open_item_post_plan or open_item_post_facts (BC-1b, P2P-3a, ME-3b, FX-3) must copy from this migration.

NOT VERIFIED
The record's gates (unit 1449/1464 with 14 reds blamed on missing history, PostgreSQL 9/9, controls 4/4 and 10/10,
byte-identical compiles, discovery timings, schema snapshot regeneration); that the rung registry refuses a duplicate
rung; ME-3b's branch; whether ME-3a's head is final.

FOR THE OWNER
The new "issue and apply in one confirmation" piece does what it says and I found no way for it to post wrong or double money; it needs a few small test additions and one corrected line in its record before it merges.
It also picked the same migration number and version step as another piece that merges first, so both must be bumped when it lands; and the stock-bill safeguard only works when someone ticks the "Stock" box, which the already-planned follow-up closes before any stock-accounting customer.

## Orchestrator ruling (2026-12-11)
FIX. No wrong or double posting was found.

Fix in this round:
(2) A zero-total issue-with-application refuses openItem.amountInvalid, as claimed. Test and control.
(3) Add negative tests and controls for openItemPost.legMissing and platform.open_item_consume_leg. The test names one refusal, not either.
(4) and (a) Fold in BILL-CLAIM amendment 1 HERE, in this packet. This settles the ownership conflict, because the guard must not fail open. Add:
- the stockLines member;
- one shared SQL stock-line function, called by the plan guard with the same refusal code;
- an older-reader refusal by name;
- byte-identical digests when the member is undeclared;
- red R5.
BC-1a and BC-1b consume it; they do not re-add it.
(5) open_item_verify_legs compares the application's target and ID with the person's confirmed input. Test and control.
(6) Lock the target row before the journal writer locks, in the same order as the other posting paths. Add a concurrency test.
(7) Declare the draft->settled move the combined operation actually performs, and pin it.
(8) Correct claim 6.
(9) The run-time direction recheck covers the combined binding.

Recorded: (1) the integrator renumbers 0141 and reader 109 after ME-3a and updates every reference to them. (10) is noted. (b) Later packets that replace open_item_post_plan or open_item_post_facts (BC-1b, P2P-3a, ME-3b, FX-3) copy CORE's bodies.

Reviewer: Fable 5.2 (Critical: money).
