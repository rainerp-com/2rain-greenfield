Verdict: REVISE
3da133efbd96ecf9ad95a08720bfcf2452f341de

Read with git only; no test was run. One must: the rest of the hole that the read before this one found. The difference itself only adds refusals, so nothing is told as proven that b9a17cc2b1 refused.

## Must
1. **Two places of a first stop are still not asked, so two stops can pass.** `lookupQueue` in `proven-reuse.mjs` collects `before` from the red queue run with the same tree and from `dispatched(candidate)`. `pr-narrow-reuse.mjs` takes over reds from two more places, and there the first stop stays unseen:
   - **The queue run of an earlier head.** `red` is only set when the tree is the same. Case: the queue stops a shard by the clock on head A. A packet record is pushed, head B. The small run on B repeats that shard and is stopped too. Reopened, it is green. The tree of A differs by the record, so `red` is null; `clock` holds one stop, `before` is empty. Answer: proven. The code itself says that a push of records is no cure, and for a full run of head A it does refuse (tested).
   - **A full run started from main.** When only main's ci.yml is that of the merge, `ci-selection.mjs` dispatches from the base, and the run has `head_sha` = base. `lookupNarrow` reads those too (`fromBase`); the new code does not. The same case then passes even on one head.
   - Why a must: the order says that a second stop by the clock of the same job runs everything. Before CI-ONCE-5 both cases did, because the red small run stood. A hang that comes and goes looks just like this.
   - Cure, in the `if (clock.size)` part only: ask the same places as `lookupNarrow`. Add every run of `queueBranch` that was not green at once and whose merge has the parents `base` and a head in `walked`; and look at `dispatched(base)` beside `dispatched(candidate)`, with the same test of the parents.
   - Tests: a stop in the queue run of the head before a record, then a stop in the small run, then green: refused. The same with a full run whose `head_sha` is the base: refused. A failed test in either place, then one stop, then green: taken.

## What holds
- **The case of the first read** (a stop in the full run or in the queue run of these very files, then one in a small run) is refused, also for a full run of the head before a record.
- **Every stop that is excused is counted.** An excuse needs `reachedLimit`, and `atTheirLimit` asks the same, so `clock` is never empty beside an excuse and the new part always runs.
- **Names.** Any stop there refuses, so a shard repeated in the selected-tests job cannot slip by under another name.
- **The limit of a full run** is read rightly: 25 minutes for the node suites and the quality job, the plain number elsewhere. A number that cannot be read matters only in a run that did not end as `failure`.
- **A second attempt, a listing that is short, a commit that is gone:** all run everything.
- **No check is left out.** Without a stop in a small run the new part is not reached, and the other ways to "proven" are unchanged.

## Small, no round needed
- No test holds the time rule for a replaced full run: that case uses `timed_out`, which refuses before the time is asked. Add `cancelled` after 30 minutes in a replaced run: refused. Without it `limitOf(job, true)` could break and stay green.
- No test holds "it was run again" for a full or queue run in the new part.

## For the owner
Nothing: no right, table, login or function; only checks.
