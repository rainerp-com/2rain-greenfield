# CI-ONCE-5: a small run stopped only by its clock is not a red

Status: BUILT (the third read, REVISE at 3da133efbd, asked for the rest of the same cure; it is in)
CI tier: pull request
Branch `packet/CI-ONCE-5` from `packet/BATCH-287` at 1144b05546. Only checks: no page, block, right, grant or migration.

## The rule
A small run in which GitHub stopped a job at its own time limit, and no test is told as failed, is "not finished", not red. When a later small run of the same files on the same main ran the same jobs to their end and green at the first try, the queue takes it. Once for each job: a second stop runs everything. A stop in a run that a newer push then replaced counts too. A changed test starts the count again, as after any red. Otherwise a replaced run says nothing, as before (CI-ONCE-2).

## The run of 29 December itself still runs full
Small run 52515399524 does not pass the new rule. Its machine did not answer the stop: the job ended after 55 minutes instead of 45, eight steps have no end, and GitHub kept no log (HTTP 404). The order says that a log that cannot be read is red, and without it nobody can show that no test had failed. The recorded answers are a test that says so, with this reason. What the rule does take is the ordinary stop, such as job 161534874049 of 28 December: 1,504 s of 1,500, one step cancelled, log kept. Batch 286's own gain of an hour would not have come from this packet; the hour that the job has since 1144b05546 is what helps there.

## How a stop by the clock is known (`clock-stop.mjs`)
| What | From |
|---|---|
| The job took at least its limit | GitHub's start and end; the limit in ci.yml |
| One step cancelled, no step failed | GitHub's answer about the steps |
| Nothing else red; the roll-up said no only to the stopped job | the same, its step "Check required job conclusions" |
| No `not ok`, no error but the stop | the log |
| No failure left out of the log | the runner's closing count, or files one after another without tests side by side |

The last row was found by trying it: Node, when stopped, leaves out a failure that waits behind another file or another test of the same file. So a stop is taken only of the selected tests and the database suites (one file after another), or when the runner had told its closing count. A stop of a unit part without that count, a browser spec or a scan stays red.

## Can a branch make its own red look like this?
- The annotation "exceeded the maximum execution time" is not read: any step can print one.
- A test told as failed has its `not ok` in the log. The runner puts `# ` before every line a test prints, so printing cannot write the closing count. A test runs the real runner to show both. A browser runner prints a spec's lines as they are, so its steps are never taken.
- The names come from ci.yml, the same file in both runs: only documents changed between them.
- Code that tampers with the runner itself could hide a red, but could as well make it green. That is the limit CI-ONCE-1 names. The same files must still pass in full afterwards.

## For the orchestrator to know: what no log can tell
Node tells of a test after its cleanup. The one test that was going when the clock stopped it may have failed already, or passed its own limit, and hang in its cleanup: then the log says nothing of it. This is so in every stop in the middle of a test, so refusing it would refuse every such stop. What protects here is the later run, which must have passed the same job to its end. If that is not enough, take out `filesInTurn` and its use: then only a stop after the closing count is taken.

## The read (REVISE at 57380a9b95), three musts
1. A stop in a run that a push then replaced was not counted, so a second one passed. Cured, tested in both orders.
2. A browser spec could print the closing count beside a real failure. Cured: only steps that tell their tests in TAP.
3. The limit above. The words that claimed more are corrected.

Its small points are in too: other spellings of `concurrency`, and tests for a second attempt, two cut steps and a roll-up red twice. The cures were not read a second time (AGENTS.md section 4).

## The second read (REVISE at b9a17cc2b1), one must
**A stop in the full run or in the queue was not counted,** so a stop there and one in the small run after it passed. Cured in `stoppedInFull`: where a small run on the walk had a stop, the full runs of the same heads and the red queue run of these files are asked too. Any job that the clock stopped there refuses, whatever its name, for a shard is repeated in the selected-tests job. In a run that ended red a cancelled job ran into its limit; in a run that a push replaced its time says so, by the limit of a full run. A second attempt refuses. Without a stop in a small run nothing is different.
Tested: the full run, the full run of the head before a record, a replaced full run, the queue: refused. A failed test there, or a job a push cut short, then one stop, then green: taken. With the check off the test is red.
**The third read (REVISE at 3da133efbd):** two places were still not asked, from which `pr-narrow-reuse.mjs` takes a red over: the queue run of a head before a record, whose files differ by that record, and a full run started from main. Both are asked now, with the same test of the parents; each is red in the test without its line. A replaced full run whose job reached its limit, and a second attempt, have a case too.
Not taken from the read: a step silent for ten minutes as a doubt. A long test is silent as well.

## Gates
- `proven-reuse` 14 of 14 (4 new tests), `pr-narrow-reuse` 33, `pr-records-reuse` 19, `main-push` 8: green on the final code. `ci-tiers` 17, `ci-checkout` 12, `test-reachability` 25, `evidence-on-demand` 10: green before the cures of the read, which touch none of what they check. ESLint, Prettier, typecheck (the project that holds these tests): green.
- `repository-hygiene`: 13 of 14; the red one ("matrix lock and legacy-process waits") needs Docker, which this machine does not have, as in CI-ONCE-4.
- The real answer and log of job 161534874049, asked from GitHub: taken as a stop by the clock.

## Not checked
- No live queue run has read a log with the select job's own token (`actions: read`, which GitHub names as enough). If it may not, the queue runs full, as today.

## Decisions
- Every old case stands unchanged. The reason of a refusal now says why behind the old words.
- The rule is in this record, not in AGENTS.md, which grows only by taking something out.
