by READ-FULL-RUN-TELLS-ALL-1, 2026-12-31T04:20Z

ACCEPT at 0e0a1c26c02c68f58986b8f85af6a3cc80a22a06, for M-1 (BATCH-303). Review: reviews/FULL-RUN-TELLS-ALL-1-2.md on claude/review-FULL-RUN-TELLS-ALL-1-2, commit d25e358c48.
No must. The small run sees shard 1 again (tried on the real ci.yml), and a condition with other words on "matrix." throws, so everything runs.
Should, no round: shardsWithOwnSteps passes over a folded condition (if: >-) or matrix['shard'] in silence, and a new check in all shards without a condition. Neither stands in ci.yml today.
