
## LINK-SET-LATER-S3 (accepted at cce70b7be; take the later head that cures C2, both halves in one commit)
BUILT: merge `c6d93a6bc` (both halves of C2 and its last tests are in it).
Wrong without a conflict and perhaps without a red test, on top of 277:
1. RIGHTS: 277's 0349 restates `contact_version_allowed` with a check on linked names. This piece's older text, renumbered behind it, would remove that check. Write it from 0349's text plus the paper-ended line. Test: who may not see the linked record still gets no name after the join.
2. LINES: 277's line loop must NOT replace `linesFollowing` (the record says it will: wrong). It drops line fields that start from an order's link, can write a line twice, and does not check that the record is a line.
3. PAPERS: a paper that prints the customer's name (PAPER-NAMES-1, `via[].relationId`) is on no list, so it closes "Change customer". Rule it `confirm`, like sent and signed.
4. READERS: 256 to 260 belong to 277. This piece takes a number above all of them.
5. CREDIT LIMIT: anything added to the joined save stands between the figure read before and the question at the end.
6. LOCKS: read Raise, held money and LOST-SAYS-1's `lockStepKeys` order together (ADR-0094 point 9).
Red anyway: migration number with five control paths, the schema picture, the shards.

## LOST-SAYS-1 (all points accepted at 5ab1c7c55 but one, cured in its lane without a further read: the JOIN REVIEW reads that difference)
Wrong without a red test, on top of 277 and with LINK-SET-LATER-S3:
1. LOCKS: 277 takes the diaries AFTER the company. In that conflict keep THIS branch's side (coverage, diaries, company and series, drafts, rows); otherwise the old order is back and the control stays green.
2. KINDS: in 0352 `lock_record_allocations` also takes the kind's row. Two machines of one kind: one statement ordered by key, or a hand-over can cross.
3. With LINK-SET-LATER-S3 the undo moves the machine that was moved THEN, not the one the link names today. Test it.
4. S3's make button holds its source row before the company, lists do the reverse: at worst "try again". Bring it into one order if it is small.
5. Migration 0348 is taken by 277 and by S3: a new number and a new schema picture.
Read `origin/claude/review-LOST-SAYS-1` for the remaining points and the suites to run.
6. The g16 reader test pins the exact query text of `storedSteps`.
7. For the join review: a loss whose ordinary linked step was taken off the list since the press can still be undone; the note names before the yes what stays (press-steps.ts near 1343 and 1650).
