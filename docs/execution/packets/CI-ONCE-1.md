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
Main moved; two requests in one group; other files; a red, unfinished or repeated run; a red of the same files in the queue; a quick run of a request that was ever red in the queue (30 days); a fork; a run of another pull request; another ci.yml; a Critical change that had only a quick run; an unreadable answer. A full run counts only with every job of today's ci.yml green at the first attempt. In the queue only its own event may take the proof.
After every landing main runs the quick jobs (types, build, unit, architecture, scans) and the changed controls, as before.

## What it gives up
- A second chance to see a test that fails now and then. Of the last 100 queue runs (14 to 28 December) 81 were green, 7 were stopped and 12 were red. The logs that could be read show a crash, a timeout, a deadlock, a missing download and chance; none shows a batch broken because main had moved.
- A change that is quick by its paths and not Critical (tests, documents, the sources of the coverage map) now gets no full run of its own; the next batch's full run is over it.
- `CI tier: pending` in a record was refused by the queue; now it is a warning on main.
- Who may push to this repository can bring a ci.yml of their own, before and after this change. The proof is no wall against them, nor against a second pull request of the same head that was closed again.

## Checked
On GitHub's own answers of 28 December: the queue's commit b24edc022 and the merge that run 52299179587 tested hold one tree, 31e312024, on the same two parents.
The script asked about the last six merges: 385, 384 and 383 are proven by their full runs 52185073785, 52143134562 and 52074525014; 381, 378 and 377 run full.
Review 1: REVISE at 79b64467d, three points (a red of the queue forgotten by a quick run, a title that could be faked, a second attempt), all closed. Review 2: REVISE at ab5a6988f, the first point also on a main that moved; closed.
Tests: `proven-reuse`, `pr-narrow-reuse`, and the older ones over the workflow. No product file changes.
