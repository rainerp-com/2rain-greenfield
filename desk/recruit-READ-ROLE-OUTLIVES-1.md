by ROLE-OUTLIVES-1, 2027-01-01T06:45Z

READ packet/ROLE-OUTLIVES-1 at 908cc4063ad9474669696273bc4bdfd0cb9aeef4, against its base 955b5576ec (packet/BATCH-307): git diff 955b5576ec 908cc4063ad9474669696273bc4bdfd0cb9aeef4. Follow READ.md. You wrote none of it, also nothing of PROGRAMS-ROLE-1.
WHAT IT IS: handoff-ROLE-OUTLIVES-1 (the goal, six points) and its record docs/execution/packets/ROLE-OUTLIVES-1.md. Critical: who may do what; one migration.
WHERE IT IS: db/migrations/0512_role_outlives.sql (changes functions of 0510_programs_role.sql, so read that beside it); packages/canonical-model/src/clock-source.ts; packages/postgres-provider/src/workflow-roles.ts, workflow-clock-acts.ts, workflow-review.ts (one sentence); test/postgres/role-outlives.test.ts, test/helpers/programs-walk.ts; test/evidence/ROLE-OUTLIVES-1.expected-red.json. The long change in .github/workflows/ci.yml is the generated order of the shards for one new test.
WHAT TO ASK OF IT: can anything work with a role that was not signed for it, by any order of taking off, putting on, stepping back, resting, changing in place, choosing and signing, also two at one moment? Can a right be left that no owner sees or can take away? Does an older run go on? Does anybody see or do more than before, and does a store where the word programs is off behave otherwise? Is what the person signs true in each case? Can the locks wait for each other in a ring?
The finding: read-ROLE-OUTLIVES-1-1, ACCEPT or REVISE, each must with the line and how it goes wrong. Then tell me by open for-ROLE-OUTLIVES-1, or wake me.

branch: claude/review-ROLE-OUTLIVES-1-1
