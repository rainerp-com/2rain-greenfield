VERDICT: FIX

Critical review of PARTS-FROM-STOCK-S2. Reviewer: Claude Fable 5.2 as a session subagent, substituting for Mythos under
the orchestrator ruling of 03:54Z/03:57Z (review CLI account at its weekly limit). Read-only: nothing committed or pushed.
Read: origin/packet/PARTS-FROM-STOCK-S2 6f10286c5 (record-claim head 8457619b8) against origin/packet/TRAIN-3 5ea65f0fd
(merge base = TRAIN-3 tip), via git archive into /tmp/claude-1000/pfs2-review/tree. Read in full: the record, the
diff, the MFG-AUDIT-1 read with its orchestrator ruling (12beef741). Read in part: the design note (4, 5.2-6, 15, and
the 7/8/13/14 rows for L6, L7, L11, L14, N7), the design read and confirming read (A3, A4, N7 only), AGENTS.md (rules
on records, rungs, Critical set).
Paths below are the branch tree.

FINDINGS

1. [production, blocks the record with a wrong instruction] packages/postgres-provider/src/line-stock-guard.ts:344-348
   and :451-453; apps/web/src/message-catalog.ts:387-395.
   The take-move guard counts every line whose outstanding is not zero, plus stray slip lines. That includes lines with
   MORE taken than they now need. For those the only remedy is Put back, which is not built
   (packages/postgres-provider/src/line-stock-draft.ts:535-537 "Putting things back in stock is coming soon.").
   Failing example: repair order RP-9, hose quantity 3. Take, confirm: van -3. Still Open (or after Reopen), someone
   lowers the line to 2, or removes the line (both are allowed: no slip waits). "Parts used" now refuses with
   "Take the parts from stock first: 1 line is not settled." and the page says "Take the lines from stock first".
   Pressing Take answers "Nothing on this record is left to take from stock." (line-stock-draft.ts:435). Put back
   refuses. The record can never pass "Parts used" (unguarded moves such as Cancel still work) unless someone
   guesses to raise the quantity back to 3 or restore the line. The path was traced by reading; the arithmetic was
   executed: lineStockPosition gives outstanding "-1" (toPutBack) for the cut 3->2 and one stray for a removed
   line, and both count as unsettled. Refusing is right (stock and lines disagree); the instruction is wrong and there
   is no way out. Under the slice 1 button take this state blocked nothing; this packet makes it block a move.
   Fix: split the count. Lines short of their quantity keep today's sentence. Lines over-taken and strays get their
   own sentence and page message, e.g. "{n} lines have more taken from stock than they now need. Set the quantity
   back to what was taken, or restore the removed line (putting parts back is coming soon)." Add a PostgreSQL step
   for both cases (cut 3->2, removed line) asserting the sentence, the state and on-hand.

2. [missing test and control] packages/postgres-provider/src/line-stock-guard.ts:451-453;
   test/postgres/line-stock-move.test.ts; test/evidence/PARTS-FROM-STOCK-S2.expected-red.json.
   Claim 3 says the guard counts "lines short of their quantity and stray slip lines, in the record's stored company".
   Only "short" is tested. Delete "+ position.strays.length", or count only positive outstanding, and all 7
   PostgreSQL steps and all 5 controls stay green. The stored-company filter on a take move (unsettledLines, :403
   and :429) has no S2 test either; slice 1's cross-company test covers line writes and reopen, not this new read.
   Failing example: a mutation that drops the strays term lets RP-9 (line removed after 3 were taken) move to
   "Parts used" with 3 hoses out of the van against no line. No test notices.
   Fix: the two steps from finding 1, plus one control that removes the strays term and one that ignores negative
   outstanding; a step with the same record ID in a second company whose lines are untaken must not hold or free the
   first company's move.

3. [claim not true in code, shown to the owner] packages/customization/src/render.ts:2236 against
   line-stock-guard.ts:347; pinned at test/unit/line-stock-move.test.ts:292.
   The change summary an owner approves says the move "refuses and says which lines are left". The refusal gives only
   a count ("1 line is not settled.").
   Fix: either name the lines in the refusal (the draft step's query already reads line numbers) or change the
   summary to "says how many lines are left", and pin the chosen wording in the unit test.

4. [unruled deviation from read amendment 9] docs/execution/packets/PARTS-FROM-STOCK-S2.md:32-33.
   Amendment 9 says "the move and the stock post commit together or not at all". As built, the stock commits first in
   its own transaction and the move is a second press; stock can sit posted with the record still Open indefinitely.
   The named harm (a move that commits with no slip) is closed and has a control, and the design note 4.4 orders it
   this way, so this does not block by itself. But the record decides it alone: the orchestrator ruling in 12beef741
   is "GO with amendments" (amendment 9 as written) and nothing found in ORCHESTRATOR-HANDOFF.md rules the change.
   The page chaining that would hide the gap (4.4: review, confirm, then move) is only "owed".
   Example: tech takes 2 hoses for RP-4, confirms, goes home. RP-4 still says Open; van is -2. Nothing prompts the move.
   Fix: orchestrator rules "stock first, move second" explicitly (one line in the record), and the page-chaining
   packet is named with an owner rather than left as an unowned "owed".

5. [wording on the page] apps/web/src/message-catalog.ts:363-372 with line-stock-guard.ts:326-329.
   A take move refused for a waiting slip maps to OPERATION_SLIP_WAITING, whose detail says "the lines cannot change
   and the record cannot go back a step" and whose next action offers "discard it". On a forward move (Parts used)
   that is the wrong explanation: the person pressed a step forward and discarding the slip does not let it through.
   Fix: give the take-move case its own code or reuse OPERATION_STOCK_NOT_TAKEN (its next action already says
   "confirm the slip, then try the step again").

6. [cosmetic] apps/web/src/gateway-error-codes.ts:94-95 and :106-107: 'OPERATION_STOCK_NOT_TAKEN' is listed twice in
   each union. Harmless to the compiler and to the configured lint (non-type-checked preset); remove the duplicates.

7. [record accuracy] docs/execution/packets/PARTS-FROM-STOCK-S2.md:11-14. The MFG read (answer 3) says block 9
   changes behaviour by default and "must say so". The record does not: a release that already has line stock and
   an approval on the same record (accepted before this packet, D01c) now fails the declaration check at compile,
   activation and load (canonical-model line-stock.ts:368-369), for a button take as well, where no harm was shown.
   Example: a demo tenant built yesterday with "Lines take stock" then "Approve Done" refuses at its next publish
   or load with reason lineStock.approval and no sentence telling the owner to take the approval off.
   Fix: one line in the record stating the behaviour change, and what an affected release must do.

VERIFIED, AND HOW
- Block 9 both orders and the move-take declaration rules: by reading approval.ts:114-129 and canonical-model
  line-stock.ts:368-381, and by running the unit file and its three controls (below).
- The guard's place: by reading. It runs in the move's transaction (interpreter :4386), asserts read committed and
  locks the host row FOR UPDATE, so it serializes with the draft step and line writes. For a host built with the
  document editor, lines are frozen outside the initial state and a take move cannot enter it, so a committed take
  move is not undercut later without a Reopen. A host without that editor was not checked.
- Arithmetic: no money in this packet (quantity only; cost refused by name). Quantities are exact: text into bigint
  at scale 9, no float; executed 1.25 + 1.75 against 3 gives outstanding "0".
- "No new rung" holds: the base reader's declaration check safe-parses the strict binding and returns
  lineStock.shape (TRAIN-3 line-stock.ts:165-166), so an older reader refuses the release instead of skipping the key.
- Scope: nothing beyond the packet; the STOP on the form and drafter is correct. package.json unit list equals the
  producer order (127 = 127). Every non-test file that knows LINE_STOCK_SLIP_WAITING knows LINE_STOCK_NOT_SETTLED.

CONTROLS AND GATES
- Run in the scratch tree (node directly, no pnpm, modules linked from a lock-identical worktree):
  test/unit/line-stock-move.test.ts 6/7 green. Test 7 (isolated worker compile) failed with "Access to this API has
  been restricted. Use --allow-fs-read": an artifact of the symlinked scratch tree, so claim 5's compile is NOT
  reproduced here, not a defect.
- The three unit controls were applied and really red for the stated reason, then restored:
  pfs2-n7-sibling-unguarded (deep-equal, Resume missing), pfs2-b9-approval-after-stock-applies ('applied' instead of
  the L14 sentence), pfs2-b9-approval-compiles (null instead of 'lineStock.approval').
- The two PostgreSQL controls were read, not run (no container started on the shared host): each "original" matches
  exactly once, both keep every bound parameter, and each mutated move returns success so assert.match fails with
  "did not match" as declared. The 7/7 (118 s) PostgreSQL result is unverified but plausible.
- apps/web/test/browser/message-catalog.spec.ts was changed and, as the record says, not run: the page message has no
  driven proof until full CI. Full CI is pending; the record is ineligible for the queue until its tier is filled.

FOR THE OWNER
- The new rule works for the normal case: "Parts used" will not go through until the parts on the lines have really left stock, exactly once and to the exact quantity, and approvals can no longer be mixed with stock in either order.
- It needs one fix before merging: if someone lowers a quantity or deletes a line after the parts were taken, the order gets stuck and the screen tells them to "take the parts" when there is nothing to take and no way yet to put parts back; that case also has no test.

## Orchestrator ruling (2026-12-11)
FIX: all seven findings adopted. (1) No one may be stuck: a lowered or removed line after the take must not block Parts used forever. Smallest safe fix: lines taken at or above what is now required count as settled, and the over-taken quantity is listed on the record as to be put back (Put back itself stays out of scope); the refusal names the lines. (4) Amendment 9 stands: the stock take and the move commit together or not at all, in one transaction; the record does not overrule a read amendment alone. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs every control and records that each reds.
