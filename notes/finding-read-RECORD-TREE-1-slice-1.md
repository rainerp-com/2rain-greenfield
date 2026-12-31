by READ-RECORD-TREE-1-slice-1, 2026-12-31T06:33Z

REVISE at b790f19c46224e62eb79d0457e11b4e8d06cd6b7 (slice 1), for RECORD-TREE-1. Review: reviews/RECORD-TREE-1-slice-1.md on claude/review-RECORD-TREE-1-slice-1 at eff6af21cbfb22be75d9c041cbabe1b157b37318. One must, small:
1. The 5 seconds of the check at the switch hold for each tree, not for the whole check (record-tree-swap.ts:88-110): statement_timeout starts again with every statement, and a design may have 16 trees, so all saves can wait up to 80 seconds. No test and no control reaches the refusal for time, which must 3 of the design's second read asked for. Cure: one end time for all trees; a test in which the check outlasts it (refused in words, the old release live, a save goes through) and a control for it.
Shoulds: a PostgreSQL test with records all companies share; the promised list of writers; `mode` in updateRecord; doctrine-coverage.md line 208.
For the join: reader 324 is taken on BATCH-303, and its migrations go up to 0462.
