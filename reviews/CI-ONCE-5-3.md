Verdict: ACCEPT
79c23ecf89faf7340c2233c18a71aaef4fb32e30

Read with git only; no test was run. Read: the difference 3da133efbd..79c23ecf89 and what it calls in `.github/scripts`.

## Musts
None. The must of the read before is cured in the code, not only in the record:
- **The queue run of an earlier head.** Every run of the queue's branch that was not green at its first attempt, and whose merge has this main and a head on the walk as parents, is now asked for a stop. The files need not be the same any more.
- **A full run started from main.** `dispatched(base)` is asked beside every head on the walk, and the parents of the tested merge decide, not the `head_sha`. A run of another pull request falls away there.
- These are the same places from which `lookupNarrow` takes a red over, as far as the walk of records and documents goes. A changed test, helper or control still ends the walk, as after any red.

## What was asked
- **Can anything be told as proven that was not?** Not by this difference. It stands inside `if (clock.size)`, before the same `return yes(run)`, and can only add a refusal or an error. All that the older code collected is still collected.
- **Can a check be left out that found something?** No. A listing that is short, a commit that is gone or more than 30 merges to look up throws, and `decideProven` then answers "run everything".
- **The tests.** By reading: without the line for main the two "from main" cases are taken, and without the queue listing the case of the earlier head is taken, for `red` is null there. So each turns red for the reason it names. The cases with a failed test, then one stop, then green are still taken.

## Small, no round needed
- The new case "at its limit in a full run that a push then replaced" uses a database shard, whose limit is one plain number. It proves that the time is asked, but not that the limit of a FULL run is used: `limitOf(job, true)` could still give the small run's number and the test stays green. One more case would hold it: `Compiler, integration, agent and selected tests`, `cancelled` after 30 minutes in a replaced full run (25 there, 45 in the test's small run): refused.

## For the owner
Nothing: no right, table, login or function; only checks.
