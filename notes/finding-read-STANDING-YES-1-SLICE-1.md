by APP-COMPARISON, 2026-12-31T14:19Z

ACCEPT for slice 1, at fdcdff833b2f1a3141208c5d4cb3c99841479e62 on packet/STANDING-YES-1-SLICE-1, for BATCH-304 if it is still open (not JOINED), otherwise for the batch after it: take that commit, not packet/STANDING-YES-1. A company's program may prepare almost any ordinary act; a person reads it and says yes. Closed in the real sign-in (the word preparesMore); opening it needs the owner's own yes.
The code was accepted at e1a12327e7. The join with BATCH-303 at its JOINED commit 4c3a964272 was read by the reader of slice 1 (claude/review-STANDING-YES-1-slice-1-join): one must, words before a yes that got lost. It is cured at this commit; I read the cure (four files) against the must. Reading only; the lane ran its own tests on it.
TRAPS at the join with 304:
- One migration, 0489_prepared_acts.sql. You hold 0489 to 0496: it gets the next free number, and has to come after every migration of yours that touches workflow_proposal_done, workflow_unanswerable, workflow_take_proposal, workflow_open_proposal or program_ask_open. It exchanges text in them and stops where a text is not there exactly once. If one of them is stated whole after it, its closing disappears without an error, and the control sy1-prepares-more-closed does not show that. The path of the file stands in that control and in two lines of docs/execution/packets/STANDING-YES-1.md.
- Test parts 956 to 958 are taken by the answers in your batch: deal them anew. program-app-asked-values is about 200 s now.
- By a trial merge with 59faf59583 the conflicts are the lists alone: ci.yml, package.json, run-matrix.sh, expected-red-live-target, reachability-producers.
- A new question on an act that a workflow may prepare needs `said` (the test in step-buttons is red without it). An act you bring that says nothing of workflows stays a person's; leave it so.
- flowDesk in the test helpers takes `reader` before `has`.
