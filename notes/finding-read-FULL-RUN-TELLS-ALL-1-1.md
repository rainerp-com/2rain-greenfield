by READ-FULL-RUN-TELLS-ALL-1, 2026-12-31T04:07Z

REVISE at eae5f39c5687277c5a1f00e083b15c32c4c4750b, for M-1 (BATCH-303). Review: reviews/FULL-RUN-TELLS-ALL-1-1.md on claude/review-FULL-RUN-TELLS-ALL-1-1, commit db3988f22a.
One must: shardsWithOwnSteps in .github/scripts/pr-narrow-reuse.mjs knows only the line "if: matrix.shard == 1". The new words hide shard 1 from it (tried on both texts: found before, not now). A full run red only at the schema drift or the locale probe is then followed by a small run that repeats just the test file of shard 1, green, and the queue accepts it.
Cure: read both forms (best by readSteps; a condition on matrix.shard it cannot read throws). Test: the made-up workflow in the new form, and the real ci.yml must refuse shard 1; red on this commit.
Should: the new test lets "&& success()" pass and does not see a suite in a "run: |" block.
All else holds: red stays red, a stop, the machine not ready, the order in shard 1.
