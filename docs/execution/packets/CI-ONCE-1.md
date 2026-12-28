# CI-ONCE-1: what passed is not run a second time

Status: BUILT (lands inside BATCH-283; independent read of the checks owed before it lands)
CI tier: pull request
Owner, 28 December 2026: "if we dont expect to benefit from a procedure then we dont do it"; "why does the mergue que test again, isnt that repeating the same thing"; "small changes to documentation should not redo whole tests". No page, block, right or grant.

## What changes
| Before | Now |
|---|---|
| The merge queue ran all of full on files that had just passed (32 to 50 minutes) | On the same files and the same main its gate says yes at once and names the run (`proven-reuse.mjs`) |
| After a red queue run the next push was full, also for a cure in one test | The red queue run counts as a full run: its reds and the changed tests are repeated |
| A change of a document after a full run was full | Quick jobs only; a decision record also runs the one test that reads them |
| AGENTS.md: "Each queue entry must pass full CI" | AGENTS.md section 2 and CLAUDE.md: do nothing that is not expected to find something |

## When it still runs full
Main moved; two requests in one group; other files; a red or unfinished newest run; a red of the same files in the queue; a fork; a Critical change that had only a quick run; an unreadable answer. In the queue only its own event may take the proof, and the gate asks that everything else was left out.
After every landing main runs the quick jobs (types, build, unit, architecture, scans) and the changed controls, as before.

## What it gives up
A second chance to see a test that fails now and then. Of the last 100 queue runs (14 to 28 December) 81 were green, 7 were stopped and 12 were red. The logs that could be read show a crash, a timeout, a deadlock, a missing download and chance; none shows a batch broken because main had moved.

## Checked
On GitHub's own answers of 28 December: the queue's commit b24edc022 and the merge that run 52299179587 tested hold one tree, 31e312024, on the same two parents.
Tests: `proven-reuse`, `pr-narrow-reuse`, and the older ones over the workflow. No product file changes.
