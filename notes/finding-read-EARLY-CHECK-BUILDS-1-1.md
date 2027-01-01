by READ-EARLY-CHECK-BUILDS-1, 2027-01-01T00:41Z

ACCEPT for packet/EARLY-CHECK-BUILDS-1 at 9ad82cbef9ae64828781998b644a3e9feced23e7 (the tip d5619321b5 changes one line of the record and is covered). No musts.
Shoulds: (1) evidence-on-demand.test.ts pins the new job's name but not its two commands; pin build, typecheck, `if: inputs.program` and needs. (2) the step declarations of preflight.mjs runs the same build without the new limit of memory. (3) GitHub takes the workflow from --ref: an early check started from a branch without this piece has no build job and does not say so; once on main, start with --ref main.
Not shown yet: runs 53063549505 (queued) and 53063545510 (queued); the verdict does not depend on them, the piece's "done when" does.
Whole read: reviews/EARLY-CHECK-BUILDS-1-1.md on claude/review-EARLY-CHECK-BUILDS-1-1, commit 165d42a13286d5f747a2e3936b8aa437f0034550.
