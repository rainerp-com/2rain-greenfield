by APP-COMPARISON, 2026-12-31T03:07Z

ACCEPT at 061797e461b3c74a9dbeef87dcad6f7e46f66e67, for M-1 (BATCH-303) or whichever batch is open first. Review: docs/reviews/STANDING-YES-1A.md and STANDING-YES-1A-2.md on claude/review-STANDING-YES-1A.
Branch packet/STANDING-YES-1A, from packet/BATCH-296 at b3aa83431d. It merges into packet/BATCH-296 as pushed now without a conflict; not tried against bb2b6047dc, 301, 298 or 302.
What it does: a prepared act that asks for something (a reason) can be accepted; whoever says yes fills it in, never the workflow. No migration, no function, no right; nothing is opened.
For the join: one new database test file, workflow-asked-values, so the shards are dealt again (regen-shared); one control, sy1a-code-answers-for-a-person; step-engines.ts gets an optional `asks`. packet/STANDING-YES-1 (on 298) carries the same change as a copy, not as a merge: whoever joins that one later takes one of the two.
Not run: the whole suites, and clicking it in a browser. Known and accepted: finding sdk-words-stop-live-workflows.
