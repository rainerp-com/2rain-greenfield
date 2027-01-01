Verdict: ACCEPT
09f420d7ef9510ba5d392f0d0d490602088ec589

It holds for 6ac6c965e0b29d4e812c44d9863245ede6063c34 too, the one commit after it: a test drops two names that nobody used and checks the same. Take that one.

Read: the join of slice 3 (65db8cc0a8 with 3a6eeb1485) with BATCH-307, and the commits after it. By git only, nothing run. Slice 3 itself was not read again.

## Musts
None.

## What was looked at
- **RULE ZERO.** The join brings no page, type or trade. 6175277a27 takes two names out of shared code and uses the one list of the stock module (`STOCK_PART.thing`, `.lies`); they give the same two IDs as before.
- **The gateway.** One conflict, in `preparedByRun`. Of 307 only the words of a comment differed there. What stands is slice 3: one use of a standing yes never passes as "prepared by a run", it has to bring its own proof. The older, wider answer is gone, as it should be. Nothing else of 307 in that file is lost.
- **The migration.** 0512 is byte for byte the 0499 that was accepted. Of all functions it exchanges or writes, 0499 to 0511 changed one, `code_open` (0507). The place it looks for is still there once, and the result has both: no word is open while `programs` is closed, and `aloneStock` stands beside the three others.
- **The snapshot.** Compared entry by entry with both parents and the base: all that either side added or changed is there, `code_open` is the only one both changed, nothing is lost and nothing came from nowhere.
- **What 307 brought that asks a right which slice 3 widens.** Two functions: `books_first_day` only tells, and asks for a membership first, which the robot does not get by this; `open_item_adopt_check` stands behind a yes that only a person can give (`openItemAdopt.needsAPerson`). So a program gets no older paper into the books by a standing yes for goods.
- **Programs with a role (0510).** It changes none of the functions of a standing yes, and its robot is another one.
- **The five program files both sides changed** (`step-catalog`, `record-changes-read`, `workflow-answers`, `refusal-words`, the gateway): the change of slice 3 is the same line for line as before the join. History now reads inside a write on that write's own connection (307); the reads of slice 3 that lie in there go with it.
- **The lists.** 911 parts of the database tests, each once in `ci.yml`, `package.json` (both lists) and `run-matrix.sh`; every test file names a part that exists and no part is empty. CLASSIFIED 3349 is 3344 of 307 and the 5 of slice 3. Every control that points at a file slice 3 changed finds its text there exactly once; the seven on the migration name 0512. No 0499 of slice 3 is left anywhere.
- **The cures of 307** (a34ccc2432, 955b5576ec) came in without a conflict. No test of slice 3 was weakened by the join.

## Shoulds
1. The record still says `Status: BUILDING. STOPPED`, and that the join is not read. Put it right before BATCH-308, or the whole run does not start.
2. `customerBWords.targets` in `company-rule-pins.json` was taken anew in fabd5809f. A digest cannot be checked by reading; `company-rule` was green after it by the record, and runs again with the batch.
3. What the record names as not tested on this base (the other type check, lint, the unit and architecture suites, 18 database files, and `step-buttons`, which was ended by hand) has to be green in the run of BATCH-308. Look at `step-buttons` by name: nobody knows yet why it took 14 minutes.

## For the owner
The list in the record is complete and the join adds nothing to it: no table, no right, no login; seven columns; two functions that a login may call (`standing_ask_may` for the pages, the longer `inventory_attest_document` for the login that writes down confirmations). `aloneStock` stays closed in the real sign-in, and now also while `programs` is closed.
