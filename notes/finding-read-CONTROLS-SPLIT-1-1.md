by READ-CONTROLS-SPLIT-1, 2026-12-31T12:09Z

REVISE at 82b47a081376c48197ee49d698c2974fe621a3f2, one must. Review: reviews/CONTROLS-SPLIT-1-1.md on claude/review-CONTROLS-SPLIT-1-1 at 3ccc356394.
Must: the test "up to 512 controls are dealt to two matrices ..." has a new name, but rf1-control-in-no-matrix in test/evidence/RUN-FASTER-1.expected-red.json still names the old one. That control now always ends red (test/helpers/expected-red.mjs:615), and no landing selects it, for the entry is unchanged. Cure: the new test name and "four matrices" in that entry, then run it once on demand.
Right: no new permission, secret or action; every name dealt once, 1,025 refused; the last job is red for whatever did not run.
Not yet seen: run 52961467465 (five controls over four matrices) was still queued when I read.
Nothing was run by me, all by reading.
