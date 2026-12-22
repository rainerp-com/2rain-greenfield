Verdict: REVISE
f83789661e74d7c7e0280e399f13ac397cd3489b

Review of the JOIN only (base 3fe4ec9f6). The pieces were not reviewed again.
In short: nothing of an accepted piece was lost, no wider right, no silent
defect found. Two loud, small defects stop the merge of this exact commit. One
is already fixed on the branch. The other is a few swapped entries in one file.
After that fix a look at the difference is enough; no second full read.

BLOCKING

B1. db/schema.snapshot.json (from lines 133426 and 150031): wrong order.
  The two versions of platform.attest_booking_approval are swapped, in
  "routines" (positions 705/706) and "routinePrivileges" (842 to 845): the one
  with "human_id" stands before the one with "human". Base has them the other
  way round. The wrong order came in with merge 02d572b6a from APPROVAL-FORM-2,
  whose sandbox sorts text differently. This is note N6 of
  reviews/APPROVAL-FORM-2.md, and the brief asked for both snapshots to be
  regenerated at the end of the join; that was not done.
  Scenario: assertSchemaMatchesSnapshot
  (packages/postgres-provider/src/migrations.ts:972-986) compares the exact
  text, order included. On the project's own database image the comparison is
  expected to fail, so test/postgres/migrations.test.ts and
  test/helpers/check-schema.ts go red. The contents are right, only the order.
  Fix: regenerate with the project's database image, or swap the two routine
  entries and the four privilege entries back. Test: migrations.test.ts.
  Still present at 97f14d708 (that commit does not touch the file).

B2. The production build fails at this commit (TS4058).
  packages/postgres-provider/src/inventory-valuation-read-model.ts:400 returns
  a type that packages/runtime/src/semantic-query-gateway.ts did not export.
  All six failed jobs of the two CI runs stopped at the step "Build" with this
  one message, so they say nothing yet about the tests behind it.
  Already fixed in 97f14d708 (one word, "export"; read, harmless). Test: Build.

WHAT WAS CHECKED AND HOLDS
- All ten accepted commits are ancestors of the tip, at the exact SHAs named.
- All 11 merges (remerge diff) and all 10 hand commits read. Hand changes in
  merges: numbers, unions of lists, record text, counts, one regenerated golden.
- Migrations 0231 to 0236: no gap, no number twice, files renamed unchanged. No
  function is replaced by two of them. Each replaced function was compared with
  its last earlier definition: every earlier clause is kept. Search path set.
- Rights: 0233 gives only to the owner seat; 0234 adds the one new right, never
  implied by "all"; the only GRANT is the signature guard's EXECUTE, accepted
  with SIGNED-MOVE-1. Nobody else gets anything.
- Controls: 5080 before, 5176 now, none missing, no name twice, every "original"
  occurs exactly once, every named test file exists. Four differ from their
  piece's text; each still removes the same protection.
- Shared lists: scripts/regen-shared.mjs --check says everything is current.
- No test file deleted, none skipped, no existing limit raised. Test titles
  missing from their old file: the approval case of the rental test (moved, see
  below), and one nested title each in price-lists.test.ts and
  record-import.test.ts, both by the older-controls piece; the assertions stay.
- Rental split: 17 assertions before, 18 after (8 + 7 + 3 in the helper). Every
  old one is there. Both files keep 470 s.
- 7 taken, 2 back: the figures use the return's own lines; a return without
  lines means all of it; one shared SQL expression. Unit and PostgreSQL tests.
- "Left to bill" after goods went back: run by me as a pure function with ten
  inputs, all right; an unreadable figure gives a reason, never a number.
- Nobody holds the named approval role: the sentence is right and tested.
- Printed fields with one name: "Name (Type)", on the PDF line and access line.
- Signature and approval on one move: all three orders are in a test (shard 219).
- Nothing outside schema, service and tests writes documentStock/v7.

NOT BLOCKING (one line each)
- A person without the right to read stock movements now sees no "left to bill"
  figure on a bill, with the reason in words. Correct, but a change they notice.
- Goods kept 0: the text reads "1 EA above what was kept of it". True, a bit odd.
- Two fields of the same name on the same record type still print alike.
- "Number provisional" comments remain in 0232, 0234,
  capability-engine-grants.ts:105 and expected-red-live-target.test.ts:845;
  SUPPLIER-RETURN-1.md still says its branch does not install alone.

CONTROLS NOT GENUINE: none found by reading. None were run by me.

JOIN NOTES: answered in the code, except the snapshot one (B1). The record,
docs/execution/packets/BATCH-254.md, does not yet answer for all of them:
- It says nine pieces and "APPROVAL-FORM-2: not joined"; there are ten.
- It names an old SIGNED-MOVE-1 commit (9a8c86da4; joined is 2d3f8a8b9).
- It stops at migration 0234 and shard 214; the tip has 0236 and 220.
- Its list of new controls lacks b254-lapsed-because-role-stands and the
  re-pointed ones of APPROVAL-FORM-2, ten of them not rerun after renumbering.
- No answer to the APPROVAL-FORM-2 and rental-split notes, no owner sentences
  for the tenth piece; "Gates" and "Not verified" still say running.

STILL TO BE SHOWN BEFORE THE MERGE
1. B1 fixed; then the whole CI green on the final commit, including Build, both
   schema snapshot checks and all browser jobs.
2. In that run, by name: both rental files, signed-move-approval,
   named-approver-standing, supplier-return, take-quantity,
   narrow-screens-charges, staff-receipt-payable, from-blank-sale,
   open-item-issue-confirmation, and the older files that use the changed
   receiving fixture.
3. owner-clicks-part-purchase (estimated 700 s) and owner-clicks-approval-people
   (estimated 570 s) inside their limits.
4. Every control green on GitHub on the final code: the 7 b254 ones,
   SUPPLIER-RETURN-1's 12, APPROVAL-FORM-2's re-pointed ones, the repaired older.
5. The record completed as above. Then the owner's word for the merge.

NOT VERIFIED BY ME
- No test, control, database or browser was run; time limits are estimates.
- B1 is from reading the comparison code and the order in base and in the other
  pieces; no database was started to see it fail.
- When I looked, the CI runs on the fixed head (51155271192, 51155484912) and
  the controls run (51153804577) were unfinished, with no failed job so far.
