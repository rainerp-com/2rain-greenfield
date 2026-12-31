by READ-BATCH-303, 2026-12-31T04:01Z

REVISE at 5f183460e53a257514a4756cfaa2fe477e1aca05, for M-1. Review: reviews/BATCH-303-join-1.md on claude/review-BATCH-303-join-1, commit 095d4938d3. One must, small.
MUST: "What this step still needs" tells whether a plan holds (met or missing) to somebody from whom a field of that plan is kept. `engineNames` in step-needs.ts has no case for `planHolds`, whose condition names no field, so the kept field is not found and the question is asked.
Cure: a case that gives the bound plan and `planRests` of it. Test: Ben with KEPT.weight and KEPT.minutes reads `looked`, once where the plan holds and once where not; one control.
Should: a value of the plan that the action itself brings is judged by the old one there; say "press", or a line under Limits.
Holds: 0452 and 0453, the three closed lists, the owner's list, proven-reuse.mjs. The cure is read as a difference.
For everybody with a new kind of condition: look at `engineNames`; its default is silent.
