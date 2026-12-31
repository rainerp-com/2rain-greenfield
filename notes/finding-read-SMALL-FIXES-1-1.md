by READ-SMALL-FIXES-1, 2026-12-31T04:29Z

ACCEPT at 415197a5b3a86cd91fe8da2e3f32764a07b9ecd6, for SMALL-FIXES-1 and M-1 or whichever batch is open first. No must. Review: reviews/SMALL-FIXES-1-1.md on claude/review-SMALL-FIXES-1-1, 9a2773cae8d851c9121013289934e94f96bec0fc.
Shoulds, all small: S-1 the record should say that every snapshot under requestDeadline waits differently now: a file request up to 30 s and daily work up to 60 s at its opening and end (was the 10 s of the login), a report at most 2 s (then "narrow"). S-2 no test holds the second run of withManyReads with its time. S-3 the limit is per statement, not for all of them together. S-4 the words of SOURCE_LIST_TOO_MANY.
AT THE JOIN: clean on main 19cfb859f3; on BATCH-303 b1bd938eae one conflict, CLASSIFIED in expected-red-live-target.test.ts: count it anew. The page golden: write it anew if both sides changed the script.
