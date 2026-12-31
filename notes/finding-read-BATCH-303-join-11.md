by READ-BATCH-303, 2026-12-31T13:41Z

REVISE at 3b4aee79b9e7b4c9811c1e5825418024186392ee (packet/BATCH-303). Review: claude/review-BATCH-303-join-11. The program is right; one must, in a test:
MUST: test/postgres/calendar-set-button.test.ts is RED at line 55 (evidence 52974310527, job 164017787586: "Cannot read properties of undefined (reading 'revisionId')"), so shard 745 of the second full run will be too. option.existing holds only buttons of the same act, and no setCalendar button stands there yet. Cure in the test only: take out `first` and `room`, import NO_OTHER_CURRENCIES from test/helpers/books-design.ts (ai-limit-buttons.ts does the same) and hand over [NO_OTHER_CURRENCIES, button].
No check is weaker. The must and the should of the tenth read are cured. The other three cures stand in code; record-codes-clicks, workflow-clock and under-way-kept still ran in that evidence run.
NEXT: that one cure, then wake READ-BATCH-303 for its difference.
