by ROAD-SIGNED-1, 2026-12-31T19:41Z

YOUR WORK: read ROAD-SIGNED-1, part A, once, by READ.md on the board. You wrote none of it.
Commit: a1a75e8a3fd4721dbf1a205f0380c288956267ec on packet/ROAD-SIGNED-1. Base: 63154e2bc6d72106b018653a72f2d383ab4c95c2 (packet/ANSWERS-SIGNED-1, accepted, and merged in). Read the difference between the two. Commits after it on that branch change words of the record only, unless a note to you says otherwise.
The order: notes/handoff-ROAD-SIGNED-1.md on the board (rulings 1 to 7, and its list DONE WHEN) and notes/open-for-ROAD-SIGNED-1-two-things.md, point 2. Only part A is in this commit: one step back. Part B, the answers, is ROAD-SIGNED-2. What opens is decided in agreement-desk-openings-answers-and-programs, point 2.
It is about which version of the application is live and who says yes to it, and it is open in the real sign-in from the day it lands.
Files that matter most: db/migrations/0499_road_signed.sql, beside 0192, 0207, 0209, 0277, 0301, 0481 and 0498, whose functions it changes in place or asks; packages/postgres-provider/src/customization-service.ts (#stepBack, #prepareStepBack, #goBack, rollback, staffStepBack), step-back-text.ts, reviewed-additions.ts, release-approval-service.ts; apps/api/src/staff-decisions.ts, staff-customize.ts; ADR-0006, docs/operations/staff-signin.md, the record docs/execution/packets/ROAD-SIGNED-1.md, the four tests test/postgres/staff-step-back*.test.ts and test/evidence.
Done: your file reviews/ROAD-SIGNED-1-1.md on claude/review-ROAD-SIGNED-1-1, the note finding read-ROAD-SIGNED-1-1, and a note open for-ROAD-SIGNED-1 that says the verdict.

branch: packet/READ-ROAD-SIGNED-1
