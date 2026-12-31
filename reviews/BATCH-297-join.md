Verdict: ACCEPT
33c4ec226d1485f6f8ba8b4ab76a2702356350f5

Read with git only: `git diff 0a51e8a756 33c4ec226d` against the three pieces, the three merges by their conflicts, and the two database pictures beside each other by script. Nothing was run. The accept is for the join as it stands before 295 and 296; that merge is judged separately.

## Musts
None.

## Shoulds
1. **The yes to an app's line must say which record, before the door opens** (the question of the record; my ruling). Case: an app makes two orders and writes the same text "Parent Amber" on both, then asks to add a line to one. The person reads "Parent Amber" and cannot tell which. The name is a link to the record, so nobody is deceived for good, and today nothing can ask. So it does not hold up this batch. Cure, for every type alike: where a type has a field with `numbering`, the review and the list of what waits say the number beside the name (`titleOf` in `packages/postgres-provider/src/workflow-answers.ts:827`); without one, the day it was made. Test: two records with one text read differently. Put it on the list of what must be done before the door opens.
2. **One test of money became weaker.** `test/postgres/program-app-do.test.ts:786-790`: the piece proved that an app cannot give the price of a line itself (0.01 was refused); now only "where the price comes from" is tried. The code still refuses it (a money field is not in `ONE_COLUMN`, `app-alone.ts:135`), but no test says so any more. Cure: try `lineField('price')` beside it.
3. **An old number in a comment.** `test/architecture/expected-red-live-target.test.ts:856` says 0420; it is 0438 now, and will move again.

## Answers

**1. Functions stated again: nobody's line is lost.**
- 0434, 0435 and 0436 are byte for byte the migrations of the piece. The older functions they state anew were last stated in 0408 to 0412 or by the site itself; nothing in 0413 to 0433 touches them.
- 0437 differs from the piece only where it had to: the lock by name, `stock_cost_owner`, the one guard for the yes, and the questions to a person built on top of 0423.
- `staff_member_closed_part`: all rows of 0432 and one new. `staff_part_waits`: all lines and two new (`roleForApps`, `asks`). `onNoForm`: all rows and `asks`. In the whole picture no changed function lost a line without a reason.
- The CHECK with three kinds holds every condition of 0423 for a workflow and an AI run. Each kind forbids the columns that only the others have. Everything that reads the table tells the kinds apart, or goes by an ID of one kind.
- The guard of the yes to a connection is the owner for every kind. That is what the bank connections (0433) asked already, so nobody gained by it. The terms of both are asked one after the other.

**2. Logins and rights: as small as they can be.**
- The rights in the picture are exactly the owner's table. Of the ten new tables, no login has a right on one.
- **The named lock is the least that works.** Without it an app can make no draft. Only the one form with one number is given; the shared form and the others are not needed, because an app does not reach that code. What remains is said in the record: this part, taken over, could hold up pages until it is stopped. It reads and changes nothing by it.
- The site has no right on a table for its guest's login, and the visitor's functions answer only for an open door at that address. The app's login reads through rules held to its live call: that company, the types that were ticked and signed. It writes one table, its trail row; every other platform table refuses it by a trigger, also the new ones of 294.
- I found no way from the site or from an app to another company.

**3. Closed: yes, all of it.**
- `outsideDoor` and `outsideBasket` are asked by the database at the door and at each question of a guest; `roleForApps` and `asks` stand in the database's list and in the program's.
- No login has a password. No file of the installation, no compose file and no workflow names a login, host or setting. `STAFF_SERVICES` without a value still starts `identity,erp` only. The site starts only by its own name, alone on its account, and listens on this machine unless told otherwise. Nothing starts the front or the answering part of the door.
- One thing runs by itself where a staff worker runs: once a minute it empties old baskets. Where there is no site, it finds none. The record says so.
- The owner's list is complete and in plain sentences.

**4. Merges, also those without a conflict.**
- What the pieces wrote and is not here is explained: new numbers, words that moved to one place, the first shape of `StepAsk` with all that 294 had added.
- Try it: the panel at the side refuses a question in words, an empty question is not sent, a password, a file or ticks can never be asked on a page.
- What an app does alone knows the new parts of 294: limits on what others take, remembered choices, a clock over records. What it does not know makes it ask, which is the safe side.
- Readers 314 (pages) and 317 (acts) clash with nobody in their own family. Suites 892 to 903 stand in `package.json`, the matrix and `ci.yml`, each number once; no test of the base is gone from a list. The two engines called `northstar.outside` are apart, and nothing names the old one wrongly.
- RULE ZERO: no page, type or trade is known by name in the new code. The orders in the tests are made in Customize.

**5. Tests and controls.** Not weakened but for should 2. The older controls that changed point at the text that decides now. The three of INT-1a that are gone, and the wall of `connection_set_service_principal`, were taken off by the accepted piece: what they guarded is gone, and the owner's seat has its own.

## For the next merge (after 295 and 296)
- `staff_member_closed_part` again from the last text there, plus the one row of `asks`. `staff_part_waits`: each place where a line is put in must still stand once.
- 295 adds `from` and `written` to `StepAsk`: they belong in `asked-shape.ts`, with no second copy in `step-catalog.ts`.
- New tables and new "is this a person" questions of 295 and 296 must stand before 0437's number, or bring the trigger and the word for an app themselves. `batch-297-closed` and `who-acts` say so if not.
- The assistant's first call has 15 bytes left. Both batches may use them: shorten purposes, never raise the limit.
- 295 comes after 1074e58af8, so the two red cases of `surface-runtime-contract` must be green then.

## What I could not check
- No test was run. The lane says 30 PostgreSQL files and its controls are green; the whole suites, and the architecture tests of DOOR-1 that need Docker, are the full run's to answer.
- The two cases of `test-lock-observability` that are red in the lane because it is root: only the run on GitHub shows them green.
