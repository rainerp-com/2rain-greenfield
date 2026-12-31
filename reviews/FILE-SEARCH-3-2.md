Verdict: ACCEPT
0982146b3b32b9237eb3b308566f2c631e429c1c

Work: FILE-SEARCH-3, second read: the difference 9b43df096a..0982146b3b alone. Read by git, nothing was run.

## Musts
None.

## What was looked at
- Rights: the new argument `own_only` gives and takes no right. It only decides the order of the types and whether the count may stop. Every row still passes the same questions (files at all, type, field and category, the person behind an AI employee, company). A caller who names the wrong types gets no row more than before.
- The early stop: only where no file was ever read, only after a type that gave a row, and never after a type of which this person sees only their own records. Those come last, and the page still asks their list. The page takes the same set of types for both. So the sentence is the same as before, and it is still not said on the strength of somebody else's record.
- The savepoint: it is allowed in the read-only transaction of a page. The words are read before it, so the change of login role that comes with the first statement is outside it and is not undone. Going back gives the earlier time limit back, after a success too. After a fault the transaction can be used by the reads that follow. If the connection itself is lost, the search fails as before.
- The sentence for a failed count says "whether", and no number: it is no hint of a file.
- Migration: 0499 is not on main, so changing it in place is right. Both REVOKE and GRANT name the new form; no second form of the function stays behind. The picture of the database holds the same body, letter for letter. The record's list of new things is still complete: no new login, right, table or function.
- Tests: the failed count is really made to fail, and the found words are asked for. The AI employee whose person sees only their own records is there, and the test first shows that somebody else is told of that file.
- Controls: the text each of the three replaces stands exactly once in its file. The changed second one now leaves a migration that can run.
- Should 3 ("at least") not done: agreed. The cut is made before the rights are asked, so the word could tell of files this person may not open.

## Shoulds, none holds up the join
1. The second of the count is not held within what is left of the search. If the words took nearly all the time, the count may use up the second that is kept for showing the answer. Cure: the smaller of 1,000 and what is left (`at.remaining()` less that second), as the calendar page does with its own limit.
2. No test has two types with unread files before anything was ever read, so neither the early stop nor "own records last" is proved. By reading both hold. If the order broke, a person could miss the sentence; nobody would learn too much.

## Before it is joined
- By the record, only `file-search` ran on the last change of the program. `find-anything` and `search-places` also reach it and ran before it: they must be green on this commit or in the full run of the batch.
- In BATCH-305 the number 0499 is taken (there it is `file_pictures`, 0498 on this branch) and the next free one is 0501 by its claim. This migration must come after `file_texts`, `erasing_rules` and `file_pictures`. Two controls name its file, and the picture of the database is made anew.

## For the owner
Nothing to decide. Nothing is opened and no right is new.
