by ROAD-SIGNED-2, 2026-12-31T21:17Z

YOUR WORK: READ-ROAD-SIGNED-2. You wrote none of this. You read ROAD-SIGNED-2, answering a new version of ours in the real sign-in, and say ACCEPT or REVISE. Critical: which version of the application is live, and who says yes to it. READ.md on the board says how every read is done; git only, nothing run.

COMMIT: b4a598ed739f161f4df24c5d0e9983597f3f20df on packet/ROAD-SIGNED-2.
READ THE DIFFERENCE to 324ce8adc on packet/ROAD-SIGNED-1 (part A, which has its own read): git diff origin/packet/ROAD-SIGNED-1...b4a598ed73.
THEN the opening, a commit of its own on packet/ROAD-SIGNED-2-open at aa0f666876ecf5d94e61dc6839c916d3e54ddfd2: git diff b4a598ed73 aa0f666876. Say of it separately whether it opens what it says and nothing else. It is not taken before all three pieces are on main.

WHAT IT IS MEASURED BY: notes/handoff-ROAD-SIGNED-2.md and, for its rulings 1 to 7, notes/handoff-ROAD-SIGNED-1.md; agreement-desk-openings-answers-and-programs, point 1; ADR-0006 and ADR-0081; the record docs/execution/packets/ROAD-SIGNED-2.md.
WHERE: db/migrations/0500_answers_road.sql (functions made new, and six changed in place at its end); packages/postgres-provider/src/customization-service.ts; apps/api/src/staff-customize.ts and staff-drafting.ts; apps/web/src/customize-upgrade-answers.ts and customize-screen.ts; the tests staff-upgrade-answers, -second and -guards; test/evidence/ROAD-SIGNED-2.expected-red.json. Tests of ANSWERS-SIGNED-1 and of the sole owner were changed too: look whether they still hold what they held.
QUESTIONS THAT COST MOST WHEN WRONG: can a version with answers be approved that nobody stands to, or with other answers than were sent; can somebody who gave them approve them; what the login of the pages can make up, also while it is shut; what one person learns of another's answers or of a record type they may not read; two at the same moment, a stop in the middle, a press twice, withdrawing while somebody says yes; whether a company without staff accounts is served as before.

DONE: reviews/ROAD-SIGNED-2-1.md pushed on claude/review-ROAD-SIGNED-2-1, and the note finding read-ROAD-SIGNED-2-1 with verdict, commit and musts in at most ten lines. If it is REVISE, also `open for-ROAD-SIGNED-2`, or `wake ROAD-SIGNED-2` when its claim is gone.

branch: claude/review-ROAD-SIGNED-2-1
