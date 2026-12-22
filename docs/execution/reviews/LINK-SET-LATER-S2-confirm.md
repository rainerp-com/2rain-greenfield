VERDICT: MERGE  (P1 is fixed on its one path and widens nothing; the review's gaps are closed or recorded as
owed. Four notes below, none blocks.)

Read-only confirm of origin/packet/LINK-SET-LATER-S2 tip 66f55ed0a against the reviewed tip feec64245
(tree compare of two git archives; 13 files differ). Nothing was run: no pnpm, no tests, no checkout.
CI run 48482242938: completed, success, workflow_dispatch, head f116a37eb. The tip 66f55ed0a adds one commit
after it that touches only the packet record.
I = packages/postgres-provider/src/module-runtime-interpreter.ts

------------------------------------------------------------------------
P1: FIXED
------------------------------------------------------------------------
- The change (I:2754-2770): the gets of the target type are resolved to their parsed definitions and those with
  a readModel are dropped; the rest of the method is unchanged. #authorizeLinkTargetRead has one caller (I:2622).
- How the result is used: I:2612-2632 computes targetReadable once for the operation's link set (when the
  target is not null) and prepareLinkSet refuses on false. A clear (target null) asks no target read.
- Scenario A (link to Company without the bookkeeping report permission): now decided by legal_entity_get alone.
  Tested end to end (test/postgres/link-set-later.test.ts, "only the record get of the target decides"): with
  bookkeeping_report_read revoked the set succeeds; with legal_entity_read revoked it is refused "unavailable"
  and the revision does not move. Control lsl2-p1-record-get mutates the filter and names that test.
- Scenario B (source type with no company, link to Item): by reading, inventory_value_get carries a readModel
  and is dropped; item_get has no company scope, so the `company === null` refusal is no longer reached.
  No test covers this shape (note 1).
- Shipped app check (script over apps/web/release/app.authored.json, grouped by sourceEntity): 9 gets carry a
  readModel; the other 40 gets belong to 40 record types, one each. So after the filter every shipped type is
  decided by exactly one get, its own; no type keeps a second record get under another permission or scope.

Does it widen what a caller can read? No.
- A missing definition is kept by the filter (`!definition ||`) and still returns false. A type whose only
  gets are read models ends with an empty list and returns false. Both fail closed.
- Every remaining get must still allow: query boundary, the get's own permission, and the company read scope
  when the get is company-scoped, at the write's policy version. Nothing was relaxed for a record get.
- The filter is looser than the record page's rule in one direction only: it does not require tier q0, so an
  extra non-q0 record get would add a condition, never remove one.
- What a caller learns from "set succeeded" vs "unavailable" is what a direct get of the target by id answers
  under the same permission and scope. The dropped gets are reports about the record, not reads of it, so no
  permission that guards the record itself stopped being asked.
- Checked for Company in particular, because the fix lets holders of legal_entity_read (without the report
  permission) reach the target lookup. A member of company A naming company B's id: the set path asks
  legal_entity_read with no company scope, then looks the row up by id (I:6243-6259; no company predicate,
  the Company table is the master). A direct legal_entity_get does the same: the gateway asks the same
  permission with the same policy input kind (semantic-query-gateway.ts:1307-1318), and the row read adds a
  company predicate only for the company LIST (I:13660-13663, companyListOnly), not for a get by id. So the
  set answers exactly what the direct get answers; it is not a new existence oracle. By reading, not run:
  no test sets another company's id (note 4).
- The count function's body is unchanged apart from STABLE -> VOLATILE (P3). Tenant and environment still come
  from the session settings only, the membership test (tenant-wide or exactly the record's company) is intact,
  grants are unchanged, only an integer leaves. No new existence or count path across companies.
- Migration 0138 was edited in place. That is safe: origin/main ends at 0137, so 0138 has not shipped. The
  snapshot diff is the volatility flag and the definition text only.

------------------------------------------------------------------------
REVIEW ITEMS: CLOSED OR RECORDED
------------------------------------------------------------------------
P3  closed. VOLATILE in the migration and the snapshot.
G1  closed, in two different strengths, and the record says so. Precondition half: a real scene (a date
    comparison that cannot run) asserts MODULE_OPERATION_PRECONDITION_UNSUPPORTED and revision 1, with a
    control. Catch-all half: a source-text test that the method contains no catch; the record calls it
    "structural" (note 2).
G2  closed with P1 (fixture link Site -> Company, allow and refuse both asserted).
G3  closed. A real member of another company reads 0, after a positive case (same principal as a member of the
    record's company reads 1); another tenant reads 0; an expired grant reads 0. Controls lsl2-g3-company and
    lsl2-g3-expired remove exactly the two predicates the review named.
G5  closed. The 21 `never` paths are pinned in the test (they match the registry's 21), each is checked alone
    on a synthetic definition, and a new `never` entry fails until pinned. A flipped entry drops out of both
    sides of the list comparison but is still caught by the loop. Controls: booking entry, back link (W5).
G6  closed. The holder now takes the staff clock advisory lock with the same key as 0047
    (hashtextextended('staff-clock-v1', 0)) and the record row; control lsl2-g6-lock swaps in
    staff_observed_time().
W1, W4, W7  closed in the comments (document-attachments.ts:241-243, 0138:21-24, I:6480-6482) and claim 6.
W2  closed in claim 4 (new key NAME only; run-time deny-by-default named as the real guard).
W3  closed (claim 10 and I:2725-2727, I:2748-2753).
G4, G7, G8  not done; recorded as owed before S3 emits (G7 with S4). G8 is also stated in Decisions as
    "assumed equivalent; not tested".
W5, W6 and the two review notes (count relies on A9; generic confirmation page issues no company)  filed
    under "Filed" for S3 and S4.
S1's own owed gaps  still listed.
Record: status BUILT, CI line points at 48482242938, record-claim head is f116a37eb (the last code commit);
its changedPaths (22) include every code and test file the fix round touched. The review copy in the repo
(docs/execution/reviews/LINK-SET-LATER-S2-review.md) is the mission review verbatim, plus a title and the
orchestrator ruling. The ruling says "W1-W7 wording in this round"; W5 and W6 were filed for S4 and S3
instead, which is what the review itself asked for.

------------------------------------------------------------------------
NOTES (no fix required for merge)
------------------------------------------------------------------------
1. Scenario B has no test. The fix covers it by reading, and the P1 test proves the readModel filter works on
   the compiled catalog. Add a tenant-shared source linking to Item when S3 makes that shape reachable.
2. The N2 catch-all guard is text-based: it sees `catch (` and `.catch(` inside the method only. A helper that
   catches, called from the method, would pass. Acceptable as recorded; a fault-injection scene stays owed if
   the policy store ever becomes injectable in a test world.
3. origin/main has moved past the branch (#232, WALKTHROUGH-REAUDIT-1, is not in it). 0138 is still free on
   main. The green run is on the branch head, not on a merge with today's main.
4. A Company in the tenant can be read by id, and so linked, by anyone holding legal_entity_read, whichever
   company they belong to; only the Company list is narrowed to the caller's companies. That is how the
   direct get already behaves, so the fix adds nothing, but if a Company get is ever scoped by membership the
   set's target check must follow. A scene with another company's id would pin it.

------------------------------------------------------------------------
NOT VERIFIED
------------------------------------------------------------------------
- Nothing was executed. "Would turn red" for the 8 new controls is by reading each mutation against its test;
  the round 1 evidence runs (48461754011, 48461756909) were not opened. Only run 48482242938 was checked.
- Scenario B end to end, and whether a tenant link may name Item as its target (unconfirmed in the first
  review too).
- The Company direct-get comparison is by reading the gateway and the row predicate; database row policies on
  the Company table were not read.
- Untouched code was not re-read beyond the Company target lookup and direct get, which the fix newly opens
  to more callers. The merge commit 1f06352b8 remains unreviewed, as in the first review.

## Orchestrator ruling (2026-12-11)

MERGE. The confirm read closes P1, P3, G1 and G2 and finds no widening of what a caller can read. Its four notes do not
block: note 1 (no test for a source type with no company linking to Item) and note 4 (no test naming another
company's id) are owed as tests in the hardening week; note 2 (G1's catch-all half is a structural source-text test)
is accepted as recorded. Rides TRAIN-3; its migration is renumbered there. This file reaches the packet through the
train (branch packet/TRAIN-3-REVIEWS), not by a push to the PR branch, to keep the CI queue clear.
