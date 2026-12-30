Verdict: ACCEPT
eb1f221111101a6cd4375f2be5f691a972175c37

Read with git only, from 3d2bd0e1d5: the own commits of 295 and the resolutions of its merges (`git show --remerge-diff`). Only `eac4cd661c` resolved anything; the other four merges are clean. Nothing was run. The commit that arrived with 294 (104916b210) is not judged here.

## Musts
None.

## Shoulds
None of these holds up tonight.
1. **More than 500 rows to tick are cut without a word.** `rowsSent` in `packages/postgres-provider/src/step-engines.ts:1498` sends the first 500; `tickedRows` in `apps/web/src/step-button.ts` says "The first 500 of N stand here" only where the ask takes a written number (`ask.open`). The bank's form "Compare" (`late` in `statement-steps.ts`) has no limit in the database and is no such ask. Case: 620 lines came later than the days that are finished; the form shows 500 and does not say so. No wrong amount can be booked: the balances then miss an amount and it is refused. Cure: say that sentence whenever `many` is there.
2. **A link can tick again.** `button-link.ts` has `several: true` (BOOKS-EASE-1), where 294 had `false` and its record still says "A link fills in no file, no tick and no key". Nothing is booked by it: the form offers only its own rows, and the review and the yes stay. Cure: one line in the record of 295 that this changed for the bank's match too.

## What was asked
- **My four shoulds are cured.**
  1. Full page is reader 314, picked question 315, with a test of both together.
  2. What is not placed is offered on no first page, own page or panel, and the pages that lose something are named before the yes, with a test.
  3. The way back to stock is tested where rate and wear meet: 450.00 less 270.00 is 180.00, and 1500 and 1590 come to 0.00. The rates are still put straight into the table; their own door is tested in `cost-rate`, which is enough.
  4. The record has the numbers, the Status, what was not run, and the dropped `labour_rate_about`.
- **Migrations.** 0434 to 0437 are byte for byte the earlier 0426 to 0429, and 0426 to 0433 are byte for byte those of 294. The two groups state no function in common. So the last texts stay 294's: `staff_member_closed_part` in 0432, `staff_part_waits` as 0432 leaves it, `bank_source_not_matched` in 0427, and every other bank function as 294 has it. `bank_source_not_matched` still refuses who may not read and leaves out nothing for lack of a right, so it may hold back the close.
- **Tests and controls.** No test file is gone, nothing is skipped, and 295 dropped no control (9,203 now; the one that is gone since 3d2bd0e1d5, `start1-another-role-is-no-lost-right`, went on the side of 293 and 294). In this step controls changed only the file name with the new number. The changed bank tests follow the one form of ticked rows (names of the boxes, a comma for a dot) and keep every amount and refusal. The new control `b295-discard-names-the-later-files` quotes a line that stands once.
- **The table for the owner is true.** Against the database picture of 294 there are 5 tables, 35 new functions (5 that the pages' login may call, 30 for nobody), 17 said anew, 1 dropped, no login and no right on a table for any login.
- **All of it is closed.** `declareEnginePart` and `declareReadyBefore`, like 294's `declareMatching`, are closed as whole kinds; buttons of engines stay closed as a part.

## What I could not check
Anything that needs a run: the whole suites, the pinned counts and digests, the size of the first call. Nine test files stand in new shards (892 to 895), and those shards stand in `ci.yml`.
