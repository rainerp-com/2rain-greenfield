Verdict: ACCEPT
d7505773ac51e9108fe845abd5f516fc7d9d2ae4

ROUND 2. Read: the three commits after `c69724ebd` (23234a6b0, 11a9d462e, d7505773a), and a trial merge into
`packet/BATCH-252` `0cf8313d3` (git merge-tree, nothing pushed). By reading, plus small text scripts and a look at the
GitHub runs the record names. I ran no database test.

**In one line:** L1 and notes 1 to 3 are closed at the cause, and I found no silent defect of medium or higher severity.
But "the default can be taken out with one `git revert`" is no longer true (see "Turning reviews off").

## Blocking defects
None.

## The five questions
1. **Can ignoring a leftover index hide a real drift? Not that I found.**
   - `plainIndexes` only explains an index that is there, under the name the failed plan declares, in its exact shape
     (columns, order, unique or not, valid, ready, owner, condition). A missing index of a live design is still "missing".
   - A name a live design declares is still compared with the live design first. A leftover never replaces that.
   - Only the failed go-live's own plan explains it. Plans that never entered a go-live still explain nothing (D1 holds).
   - The unique-index rule moved from "every column unnamed" to "one column unnamed". That is right: that column is empty
     in every live row, no index here treats empties as equal, and the compiler refuses a unique field with a default on
     an existing table (`storage.ts`, scopedUnique: `field.defaultValue !== null`). Once any live or undecided design
     names the column, the index is refused again.
   - A unique and a non-unique text field of the same name cannot both be prepared (the shape fingerprint holds the key).
2. **Widened choice check at go-live: sound.** The new check is always the union of what is stored and what the design
   needs, so nothing is dropped. It accepts exactly the extra options the final check accepts. An option nobody names
   still stops it. The options are read before the table lock is taken.
3. **Re-declared control and the five guard tests: no claim is weaker.**
   - `builder-pending-competing`: the test is unchanged. The mutant is still refused with the same code, but now after it
     stored rows, and the row comparison catches that. The unchanged product writes nothing. By design of claim 1 there is
     one protection fewer behind this check: storage drift no longer stops a second field by accident.
   - The five guard tests now use a unique index over a column live in the other company. That is the case that must stay
     refused; the old plain index is the case L1 says to accept. Two mutants that accept everything turn them red, so the
     index is the only drift in them. The state is reached by pointing at a release directly, and the test file says so.
4. **`db/schema.snapshot.json`: order only, confirmed by script.** Same 1138 routines and 1688 routine privileges; only the
   two `attest_booking_approval` overloads changed places. BATCH-252 already has this order.
5. **The skipped 5 s limit: the reason is sound, one number is wrong.** A lock timeout inside a go-live is swallowed as
   RECONCILING and becomes CUSTOMIZE_ACTIVATION_FAILED, which counts as a failure. My first-round advice (55P03 is already
   a wait) was wrong there. But the limit is five failures, not three (`staff-decisions.ts:271`). See note 1.

## First-round findings
- L1 closed: date-time field, search index over a live column, and (found by the lane) a field unique within its parent.
  The test covers both companies and lets the second go live. Two controls, each removing one of the two rules.
- Note 1 closed: the live designs are read again for each search-key rebuild. The test has two keys and a real go-live of
  the other company in between; the mutant loses the field.
- Note 2 closed in words: the refusal, the owner's page and staff-signin.md now say a second approval does not help.
- Note 3 closed, with a test and a control.
- The lost control for the per-release clause is named in the record.

## Evidence
- Script: 142 control entries over the touched files; each `original` occurs once and each named test exists. Same on the
  trial merge, once `BUILDER-PENDING-1` is resolved.
- The seven GitHub runs exist and are green. By job name they hold the 24 controls and 15 test files the record names. In
  51000955339 I saw commit `11a9d462e` checked out; the last commit changes only the record.

## Non-blocking notes
1. Record, follow-up 2: "three failures" and "three busy moments" should say five. The search-key rebuild ALREADY has the
   5 s limit (older than this packet), so this happens today: if five passes in a row each meet a read or save longer than
   5 s, an approved text field is given up. With the shorter gap between passes in GO-LIVE-WAIT-1 that can be under a
   minute. It is loud. The comment at `TABLE_LOCK_TIMEOUT` ("every caller reads as try again later") is false for a
   go-live. Worth a small follow-up now that reviews are on.
2. A choice field's go-live still waits without limit for an exclusive lock on a shared table, holds the one storage lock,
   and other companies' reads and saves of that table queue behind it. Loud, listed by the record, not fixed.
3. "An index that is not unique enforces nothing" has one exception: PostgreSQL refuses a very long value that does not
   compress (over about 2,700 bytes) in any such index. Text may hold 4,000 characters. A failed "make it searchable" can
   so refuse another company's long note. The save fails with an error, nothing wrong is stored, and a searchable field
   that did go live does the same. Say it in the comment.
4. `neverLiveEnumOptions` is also read for date-time capture checks, which do not use it: wasted time under the lock.
5. No start-up line says an unset setting now means `on` (listed by the record).

## Merging this tip into packet/BATCH-252
1. Exactly two files conflict: `test/evidence/BUILDER-PENDING-1.expected-red.json` and the packet's record.
   - Manifest: take this tip's longer claim, but keep the file name `0223_storage_reviews_on.sql`. The new expected text
     `competing review changed stored data` merges by itself; make sure it stays. Taking this side whole leaves a path
     (`0220_storage_reviews_on.sql`) that does not exist in the batch.
   - Record: take this tip's record-claim block with the path changed to 0223.
2. The migration change (a comment only) lands in `0223_storage_reviews_on.sql` by rename detection. Check that no
   `0220_storage_reviews_on.sql` came back; `0220` is `labour_rate_lines` there. No function text changes, and no
   migration 0224 to 0226 replaces one of its functions.
3. `db/schema.snapshot.json` comes out byte for byte as the batch has it. Never take this branch's copy: it lacks the
   batch's other migrations.
4. `module-storage-materializer.ts` merges cleanly (the batch did not touch it). No test file was added, so shards,
   CLASSIFIED and package.json do not change.
5. Run again on the joined tree: the 11 controls of run 51000955339 (builder-pending-competing now against 0223), and the
   test files module-storage-failed-leftovers, -undecided-review, -in-flight-guard and staff-upgrade-settles.
6. Correct `BATCH-252.md` line 8: L1 is fixed, and its `git revert` sentence is not true (next section).
7. `packet/ROLLBACK-DRIFT-1` already contains `11a9d462e` and restates two older tests: join it after this tip.

## Turning reviews off again
- `c69724ebd` is still one separate commit and nothing later changed its code. But it is not the last commit any more, and
  a plain `git revert c69724ebd` now stops on conflicts:
  - on this tip: `docs/operations/staff-signin.md` (round 1 edited the same long line);
  - on BATCH-252 today: `package.json` and `test/helpers/reachability-producers.ts` (test lists);
  - on BATCH-252 after this merge: all three.
- The code that matters reverts cleanly: `staff-drafting.ts`, `staff-main.ts`, `customization-service.ts`, and the test
  fixture, which then sets `on` for the clicked journeys again. By hand: keep the batch's test lists without
  `staff-drafting-setting.test.ts`, run `regen-shared`, and put back only the sentences about the default.
- The record's "so it can be left out" should say this. Without any code change, one deployment can be switched with
  `STAFF_ERP_DRAFTING=no-storage`.
- My first-round reason for leaving the default out (L1) is gone. Notes 1 and 2 remain, both loud; the orchestrator decides.

## Not verified
- Any test, by running it. Full CI on the joined tree. The 13 re-pointed controls the record still names as not run.
- A failed dated report and a leftover foreign key or capture check on a database (the record says the same).
- The refused second approval through the real Decisions page: tested on the storage service only, the page by its text.
