Verdict: ACCEPT
ee1b3d1c79072bf6ad32e3f320eb827397db2366

ONE-DOOR-1, round 1. Own commits only (base BATCH-258 18f22d472). The branch now stands at
d391197d1; that commit changes only the packet record, so this verdict covers its code too.

## Blocking defects
None found.

## The seven questions
1. (a) One function. By line-by-line reading the press is unchanged: lines, own totals, header totals, posting
   rule, steps, receipt, counting; same client, transaction, error codes and change list. A linked move differs in
   three ways: it now also meets the kernel's guard of posted records, as a press by hand already does, and it has
   two new run-time refusals (counting, a step of its own). No live design can meet those two: the compiler
   refuses both from the same compiled facts.
2. (b) What an approval binds: the action, the compiled step, the release and its fence, and the image of the first
   record with its link column. So the linked record's IDENTITY is bound; its stage and revision are not.
   - Link changed to another record: the approval no longer counts.
   - Linked record moved on: the approval stands, but the presser's reviewed token holds its revision, and that
     record's own checks run again. If it refuses, both records and the approval stay as they were.
   - Design republished, step changed or taken away: release and fence differ, so a new approval is needed.
   - Approver lost the right or the role: asked again when the approval is used.
   - Approval from before the packet: a move without a step keeps its old digest; with a step it does not match.
   - Two records, two presses, two people at once: record bound, used once, rows locked. Read, not raced.
3. Surfaces: Record approvals, the record page, the decide answer and the named-approver check never give the
   name. The missing read is said only after the authority check. I found no e-mail, notification or assistant
   text about record approvals.
4. Rights: both permissions are asked in the record's company at the locked epoch. The second is asked AFTER the
   first record's UPDATE, in the same transaction, so a refusal undoes everything (unchanged, but "before anything
   is written" is not literally true). An AI employee or a standing authority cannot take this path.
5. Release verification: not weakened for existing designs. For approval plus step it checks the review's answer
   (needs approval, no grant, no steps); the refusal of the WRITE is proven only by O2, not at release.
6. record-read-state.ts "Found, not fixed": real, older than this packet, MEDIUM but narrow. See note 1.
7. One place: the ORDER, the posting rule and its guard, yes. Totals, steps and counting are still callbacks that
   each caller passes, so a consequence that needs the caller's own state is still written twice. Around it go the
   customer's door (SQL 0203, 0205), the engines (stock documents, slips, open items, journals, card payments) and
   the further records of a multi-record Raise. All as before.

## Non-blocking notes
1. packages/runtime/src/record-read-state.ts, headerGet: takes the first active get of the type by query id. For a
   booked type that is `<type>_booking_detail`, which asks the bookings right, before `<type>_get`. For an approval
   of LINE changes, a role with the bookings right but not the record's read could see the proposed values and
   approve; one with the read but not the bookings right is refused. Not across companies. The named-approver
   check has the same `gets[0]` (packages/compiler/src/move-approvals.ts:107). Own small fix, before the first
   customer: take the read-back of the type's create, as this packet does for the linked record.
2. "Your approval covers this step" is read from TODAY's design and link, and everybody who sees the request sees
   it. For a request from an older release, or after the link changed, it is not true. Harmless: use is refused.
3. A linked type without an active create gives `unavailable` for ever ("try again in a moment"), and compile does
   not warn. I did not establish whether an owner can author such a type.
4. A board press never offers "Ask for approval" (approvalMove is undefined for boards, surface-runtime.ts:6325); a
   missing approval then reads "unavailable" without naming the approval.
5. If somebody else's request exists that this person is not shown, "Ask" can lead back to the same Ask page
   without an explanation (surface-runtime.ts, the linked branch after askApproval returns 'confirm').
6. Hand over / Return: the approver reads the action and the visit, not WHICH unit. A booking swapped after the yes
   goes out on the old yes. Say it in the sentence, or bind it, when BOOKING-EDGES-1 joins.
7. A person with the decide right but not the named role gets `linkedReadRequired`, not `notDecidable`.

## Controls
All six new controls are genuine by reading: each removes one protection and names that protection's own message.
Gap: the run-time refusal of a linked move that has a step of its own has a unit test, but no control. The
re-pointed older controls keep their mutation. The changed architecture tests are not weaker.

## Join notes (trial merges, text only)
Before any join: 173 is free of the readers named below. Equal reader numbers merge SILENTLY, so renumber by hand:
BOOKING_EXCHANGE (259, BILL-LINES-STAGE-1) and FACTS-1's BOOKING_PERIOD and OWN_WORK are all 163, and FACTS-1's
161 and 162 are taken in 258; BOOKING-EDGES-1 and GREEN-TAG-1 still use 145 to 149, long taken. This packet has no
migration; the others clash on 0254 and 0255.
- BATCH-259: conflicts only in ci.yml, package.json, render.ts (two imports, keep both), reachability-producers.ts.
- BOOKING-EDGES-1 (ab30bce24): the join that needs thought.
  a. Its step has new outcomes. `stillHeld`, `letGo` and `goesOn` let the first record move while the linked one
     stays; `move` may run ANOTHER of the linked record's moves (`elsewhere`), into the same stage. The approval
     binds only the compiled step, so an approver told "this also moves the visit" would have approved something
     else. Decide it: refuse those outcomes on an approved action, or say them to the approver and bind them.
     Test: approve, let a second holder take the unit, press.
  b. Who keeps the unit must be readable by the approver: add it in `approvalLinkedSteps` and
     `approvalStepsReadable`, so the page and `decide` ask the same question.
  c. `keeps` on the compiled step enters the approval digest by itself. Keep it that way.
  d. Hold writes are a new consequence of a move, but they run before the linked record moves and in the state
     writer, not in `record-move-after.ts`. Keep the census, and say so in that file's header.
  e. Its `linked-step.ts` still has the old refusal of approval plus step. Keep this packet's narrower one, and
     its extra keys. record-state-writers.test.ts needs both lists.
- GREEN-TAG-1 (88d578bd1) and FACTS-1 (4e512a011) carry the same step outcomes, so a. to e. hold for them too.
  - `previewLinkedSteps`: they moved it to `withRecordWrite` and added `previewMoveWarnings` beside it. Git shows
    one large conflict: keep their transaction, this packet's `stands` + `withOwnApproval`, and their warnings.
  - surface-runtime.ts: `askApproval`/`approvalStep` against their inline version with `heldWarning`;
    `renderMoveApproval` gets both a warning and the step text. Keep both, on the linked path as well.
  - semantic-operation-gateway.ts: keep their check of malformed conditions AND this packet's narrower refusal.
  - An opened record still refuses an approved move (`opened-record.ts`). That stays right; do not lift it here.
- HAPPENED-1 (0782c319c): shared lists only. No overlap with the move path.
- BILL-LINES-STAGE-1 (849d62614): shared lists and the render.ts imports only.
- TOTALS-KEPT-1 relies on stored totals being refreshed after the shared write: they are, for both callers.

## Not verified
- No PostgreSQL, browser, control or full suite was run; the lane's counts are its own claims.
- Run here: record-move-after 4 of 4. approved-linked-step (unit): the whole file hit my time limit without a
  result; two of its tests, run by name, passed (what is bound; the approver's words).
- Two confirmations truly at once; lock order against policy writers; a play-through over two releases.
- Whether boards offer actions with a step (note 4); whether note 1's design can be made by clicking.
- The join was read from trial merges, never built. One thing to know: my trial merges first wrote loose,
  unreferenced git objects into ~/2rain-fix242 (no ref, index or file changed); later ones went to my own folder.
