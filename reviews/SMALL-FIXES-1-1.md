Verdict: ACCEPT
415197a5b3a86cd91fe8da2e3f32764a07b9ecd6

Read by READ-SMALL-FIXES-1, 31 December 2026, by git only: the change from c110f6b0bc. Nothing was run; where the record says a test or a control ran, that is its writer's word.
In short: all four faults are cured where they arise. The new limit of time gives nobody more rights and leaves no connection in a bad state. It does change how long some other reads may wait, in both directions, and the record does not say so (S-1).

## Musts
None.

## 1. The limit of a snapshot (`request-context.ts`)
- **Rights.** No question is left out and no answer is reused for longer. The end still asks for the live session and the live policy. When time runs out there, the whole result is thrown away, never sent unchecked. A right that could not be asked in time is an error and not a "no": neither `authorizeCurrentPolicy` nor `previewEligibility` catches it, and `allowed` forgets a failed answer, so the next one asks again.
- **AI employees and work with nobody present** still ask live, each question by itself. A workflow that reads a source builds its reader without `together`, so the new word SOURCE_LIST_TOO_MANY does not reach it from there: a short wait is still tried again and does not become "unsupported".
- **Two at once.** The time is worked out inside the turn of the snapshot, from the request that asks. Nothing is shared between requests.
- **A stop in the middle.** If the time is over before BEGIN is sent, or the database ends the opening, `#discard` rolls back and gives the connection back. If it happens at the end, the failure is handed to `releaseConnection`, which destroys the connection. That also covers the one new case, BEGIN done and SET LOCAL refused, where `open` is still false and no ROLLBACK is sent.
- **Back to the pool.** SET LOCAL ends with the transaction and RESET ALL follows. No limit travels on.
- **The number in the text.** It is a whole number of at least 1, so it is never 0 (which would mean no limit) and nothing of a person's gets into the statement. `within` is handed on only where it is finite.
- **BEGIN and SET LOCAL in one message** take no snapshot, so REPEATABLE READ and the later SET TRANSACTION READ ONLY work as before.
- **Read again after a right changed.** The second run keeps to the same time through `requestDeadline`; without `within` it is the old line.

## 2. A robot and the four questions about makes
The test changes one thing only, whether this is a person, and shows first that the person gets through all four. The four controls each take out one check in 0439, and each text stands there exactly once. This is the proof that was missing.

## 3. More than 500 rows to tick
The sentence stands with and without the box for another number. "Cannot be ticked on this form" is said only where there is no such box. The number is that of the rows this person was given to pick from, so it tells nothing new.

## 4. Two menus
Only menus of buttons and the account's menu are touched; one inside another and other folds stay. No menu is drawn open by the server, so nothing closes by itself when a page loads. The page golden differs by the eleven lines of the script and nothing else (compared key by key).

## Shoulds
- **S-1. Say in the record that other reads wait differently now.** The limit goes by `requestDeadline` for every snapshot, not only for `withManyReads`:
  - Longer: a file request has 30 s and an item of daily work 60 s. The opening and the end there had the 10 s of the login and may now take up to that time, holding a connection. `document-attachments.ts` (the sources of a template) opens such a snapshot. Its reads did this already. Cure if wanted: take the smaller of what is left and the limit of the login.
  - Shorter: a report runs with at most 2 s for a statement. Its end had 10 s. If the same person's save holds the session for more than 2 s just then, the report is now answered as "narrow", as if it asked for too much; before, it came late. Pressing again helps, and nothing wrong is shown.
- **S-2. No test holds the second run of `withManyReads` with `within`** (a right changes meanwhile, and the reads are made again within the time). The control `b281-lines-read-again` holds only the branch without it. Add one case beside `current-policy.test.ts`, or name it under "Not covered".
- **S-3. "Stops in time" is a little more than is true.** The limit is set once, at the opening, and holds for each statement. Several slow statements can together take longer than the five seconds; `rightsOf` looks at the clock between parts, not between columns. It always ends, which is what was asked for. One sentence in the record is enough.
- **S-4. The words.** SOURCE_LIST_TOO_MANY tells a person that there is too much to work out, also where they only waited for their own save. This was so for the rows of a list before; it is now so for its rights too.

## Rule zero, money, companies
No type, trade or page is known by name. No migration, function, login, right or table: the list of new ones is empty, and the change bears that out. No money or stock is touched.

## At the join
Tried with `git merge-tree`. Against main 19cfb859f3: clean. Against BATCH-303 b1bd938eae: one conflict, `test/architecture/expected-red-live-target.test.ts` (the number CLASSIFIED; count it anew, do not pick a side). The page golden merges without a word and must still be written anew if the script of the page changed on both sides.

## For the owner
Nothing to decide.
