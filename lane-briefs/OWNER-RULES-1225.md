**RULE ZERO COMES FIRST: GENERAL BLOCKS ONLY. NEVER A HAND-MADE PAGE. Read RULE-ZERO.md in this folder before anything else; it wins over every brief: `git show origin/claude/lane-briefs:lane-briefs/RULE-ZERO.md`. If no block can make it, build the block first. A reviewer answers a new hand-made page with REVISE.**

# Owner's ruling of 25 December 2026: less upkeep around the tests (BINDING; where an older brief says otherwise, this counts)
1. EXPECTED-RED CONTROLS are written only for five areas: money, stock and bookings, permissions, company separation, signing. There, one per claim that a silent harm cannot happen. Everywhere else a normal test is enough: write no control. Reviewers ask for no control outside these five areas.
2. AN OLDER CONTROL THAT NO LONGER FITS THE CODE: outside the five areas delete the entry and name it in the packet record; inside them repair it. The test itself always stays.
3. WORDING, NAMING AND EVIDENCE REMARKS never cost a review round: one line each under "Filed" in the record. Only a real product defect earns another round.
4. No rows in ledger.md or review-log.md. The reviewer's verdict and the SHA it was given at stand in the packet record.
5. Unchanged: independent review before risky work is merged, the database and click-through tests, the full run in the merge queue. Never weaken a test to get to green.
Until packet/CONTROLS-TRIM-1 is on main the old runner still refuses a failure that a control did not declare: inside the five areas declare the extra test; outside them the entry goes. Once it is on main: merge main and follow the new AGENTS.md.
QUICK CHECKS BEFORE ANY FULL RUN (joining lanes): types, lint, `regen-shared --check`, architecture, unit, compiler and integration tests, and the database snapshot check. All green on the last tree, with counts, before you write that a batch is ready; no full run starts with one of them red. What the sandbox cannot run (architecture tests that need a real Docker or a user who is not root) you name one by one: the orchestrator runs exactly those before the full run.
Do not restart or rework what is already built in batches 270 to 273 for this.

## Never end your turn while something still runs (orchestrator, 26 December 2026)
Nothing wakes a cloud lane: a run left in the background when you end your turn is lost, and the lane sleeps for good. Three lanes stopped that way tonight with their gates unfilled. Wait in the foreground, in pieces of at most ten minutes, until every run has ended and its result stands in the record. Only then set the Status and push. If you cannot finish, write what is still open in the record and push that.
