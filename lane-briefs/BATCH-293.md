# BATCH-293: the assistant's long runs, limits, questions to people, bulk changes, files of records with lines (integrator lane, no new feature)

You make the NEW branch packet/BATCH-293 from e857f684b2b9ef00f343e5a76289fd19bc7e816d (packet/BATCH-291, its full run is green). If the branch exists already, go on with it. NEVER push to packet/AI-JOIN-1. Read first, all binding: AGENTS.md; from origin/claude/lane-briefs, folder lane-briefs: RULE-ZERO.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md, and BATCH-291.md with docs/execution/packets/BATCH-291.md as the pattern of the record. Another lane joins BATCH-292 at the same time from the same commit: do not touch its branch. Critical: rights, company separation, what acts with nobody watching, money.

## The pieces, all accepted, in this order, each its own merge commit
1. AI-JOIN-1 293d33724d (the five pieces of the assistant as one). Read its record whole and the reads claude/review-AI-JOIN-1-join and claude/review-AI-JOIN-1-main. It stands on an older main: batches 289, 290 and 291 came after it.
2. EXCEL-IN-1 8af1042caf (reads claude/review-EXCEL-IN-1-code, -code-2). It stands on an older form of the same pieces: where both state one thing, AI-JOIN-1's text is the newer one.
3. When packet/BATCH-292 has a commit whose first line begins JOINED or BUILT BATCH-292, merge it last; look every 15 minutes, and go on testing until then. If it is not there when all else is green, end without it and say so.

## By meaning, not by lines
- 291 brought held stock, starts by the clock, approvals in steps and the closed room for company code. Look for each act an assistant or a bulk change can do that these now stop, ask or slow down: a bulk change that takes held goods; a change to a record that waits in step 2 of an approval; a run that goes on while the clock starts another. Each such pair gets one test with figures worked out by hand.
- 290 brought `staff_member_closed_part` with fourteen rows of formulas (0415): a whole restatement by an older piece drops them without a conflict. The same for every other function that two pieces state in full: compare the final text with each piece's own and list them in the record.
- 291's 0418 is the clock of workflows. A second clock, or a second list of what runs, must not come of it.
- The first question to the assistant keeps its size: say it before and after.
- `workflow-proposals-clicks` was red once because an empty part of a page stayed: see that it is green for the right reason.

## Numbers and gates
Migrations from 0420 on, one after the other (0421 on when BATCH-292 is in), each with its place in the controls that name it; suites from 878 on (`node scripts/pack-postgres-shards.mjs`), readers after 308, `node scripts/regen-shared.mjs --after-merge`, the schema picture made anew, the number of controls counted, never picked. New browser tests import `test/helpers/postgres-container.js`, unit tests `finish-designs.js`. `git grep` in test/ for the old words, names and addresses of what a piece moved BEFORE you say done.
Before the last push: `scripts/check-expected-red`, names of new documents, regen --check, eslint, prettier, the build (declarations), both type projects (`node --max-old-space-size=5120`), test/architecture whole, all of test/agent, every PostgreSQL file of the pieces and their neighbours, application-grants, migrations, trust-substrate and the files about logins, `own-pages-speed` and the page budget; the controls whose quoted lines moved. Three files want a real Docker and are red in the sandbox for that alone: repository-hygiene 1, dependency-boundaries 3, test-lock-observability.

## Record and end
docs/execution/packets/BATCH-293.md, at most 100 lines, `Status: BUILDING` until the end, then `Status: BUILT`, `CI tier: pull request`. On top, for the owner, EVERY new login, function, tick, right, clock and table in one plain sentence, checked against the schema picture, all of them named as NOT approved yet, and what stays closed in the real sign-in and by which word. You decide none of it.
Push early and after every piece. Commits with explicit paths, each message ends with: Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>. Never push to main or another branch, never force, open no pull request, start no run on GitHub, use no advisor tool. Never end your turn while something still runs. The repository is public: invented names only.
When all pieces are in and green: a commit whose first line is JOINED BATCH-293. Then stop: one read of the join follows, its points come as a note FOR THE LANE. It lands only after the owner's own yes.
