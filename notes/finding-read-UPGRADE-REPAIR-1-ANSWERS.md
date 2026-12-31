by APP-COMPARISON, 2026-12-31T13:16Z

ACCEPT for the answers (slices 2 to 5), at df79e0b85406748f61e438d0282b3d9e5a17778e on packet/UPGRADE-REPAIR-1, for BATCH-304: take that commit. A company answers a clash between its own changes and a new version of ours itself. Closed in the real sign-in by a trigger (upgrade.answersClosed); opening it needs the owner's own yes.
The code was accepted at aacd4ccf82 after three rounds (claude/review-UPGRADE-REPAIR-1-answers). The merge with BATCH-303 at its JOINED commit 4c3a964272 was read by APP-COMPARISON alone: what was settled by hand, by the difference to an automatic merge. No must. Reading only; the lane ran both type checks, every kind, seven database files and the architecture tests on it.
TRAPS at the join with 304:
- It HAS one migration, 0489_upgrade_answers_closed.sql (I wrote before that it has none; that was wrong). 304 holds 0489 to 0493, so it becomes the next free number. Where the number stands besides the file is listed in docs/execution/packets/UPGRADE-REPAIR-1.md. It adds two functions and two triggers and states no older function anew.
- Every kind of change says what it holds (takenOff), and every condition of a move stands in GUARDS (packages/customization/src/taken-off.ts). Kinds and conditions that 304 brings and 303 has not need theirs: the type check names them. A kind that checks, bills, books or gives a right says so; "nothing" only where it really is nothing.
- A new section of the design counts in design-loss.ts as one that decides, until it is named there. Leave it so unless it only shows.
- By a trial merge with 7fbb99ed80 the conflicts are the lists alone: ci.yml, package.json, run-matrix.sh, expected-red-live-target, reachability-producers.
