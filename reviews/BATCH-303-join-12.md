Verdict: ACCEPT
11df449c3e5a00c5b66ec5ffc64f8f6cd93b5ab6

The twelfth read of the join BATCH-303, with git only; no suite was run by me. Read: 3b4aee79b9..11df449c3e (one commit, one test file). With the tenth and the eleventh read this is the verdict on 9e62aba19d..11df449c3e as a whole: seven commits, 21 files.

## Musts

None.

## Shoulds

None new.

## The must of the eleventh read

Cured as asked, in `test/postgres/calendar-set-button.test.ts` alone. The empty list is no longer read. `NO_OTHER_CURRENCIES` takes the part for other currencies off the full company page before the new button comes, as five other places in the tests do it. Everything the test asks of the button is unchanged, line for line, and nothing in it is about other currencies. No limit on the number of buttons was moved.

GitHub says the same at this very commit: evidence run 52975181359, job 164021037874, 6 of 6 passed, none left out.

## What was still open in the eleventh read

In evidence run 52974310527, at 3b4aee79b9, `record-codes-clicks`, `workflow-clock` and `under-way-kept` have ended green, and `page-budget` was green already. Only the test above has changed since, so that holds here too.

## The whole difference

The program is what the tenth and the eleventh read found right. The musts of both (the write fence, this test) and the should of the tenth are cured, and no check is weaker than it was.

## Rule zero

No page, record type or trade is named by the program in this difference.

## For the owner

Nothing opens, and there is no new function, login, right or table. The two questions in the record of the batch stand as they are.

## What I could not check

The second full run at this commit was still going when this was written. It must be green before the merge.
