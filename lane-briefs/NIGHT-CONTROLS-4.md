# NIGHT-CONTROLS-4: two break-it checks of batch 292 name one test too few (tests only, small)

Make the NEW branch packet/NIGHT-CONTROLS-4 from b8ffbb94cfd1352abfece2157ec231ccc3c72254 (main). Read AGENTS.md first, and "INSTALLS" and "POSTGRES IN THE SANDBOX" of lane-briefs/FIELD-MEANING-1.md on origin/claude/lane-briefs.

Run 52837044186 on GitHub is red for two controls. In both the mutation is caught, but one test more falls than is declared:
1. `count-speed-columns-stated` (test/evidence/COUNT-SPEED-1.expected-red.json): also "a release that names no movement table" in test/postgres/count-speed.test.ts.
2. `ics-receiver-takes-an-average` (test/evidence/INTERCO-STOCK-1.expected-red.json): also "a confirmed line of a move without a movement is refused" in test/postgres/company-moves.test.ts.

For each: apply the mutation, read WHY that test falls. Only because an earlier step of the same test file failed or left something behind: make the test stand by itself (put back in a `finally` what it took), and declare nothing. Because the mutation really breaks what it says: declare it with the words of its own failure, never a general one such as "strictly deep-equal" if a sharper one is there. If a test falls for a reason that shows a fault of the PROGRAM, stop with a commit STOP NIGHT-CONTROLS-4 and say it.
Then run both controls with `bash scripts/check-expected-red.sh --run <name>`, each red as declared and restored, and at the same time, as far as the sandbox has room, every other control that names test/postgres/count-speed.test.ts or company-moves.test.ts and points at db/migrations/0420_count_speed.sql, for they can have the same gap. Then check-expected-red.sh without a run, eslint, prettier.
Record docs/execution/packets/NIGHT-CONTROLS-4.md, at most 15 lines, `Status: BUILT`, `CI tier: pull request`. No program file changes. Explicit paths; each message ends with: Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>. Push only to your branch, open no pull request, start no run on GitHub, use no advisor tool. Invented names only.
Ends with a commit whose first line is: CODE FINAL NIGHT-CONTROLS-4
