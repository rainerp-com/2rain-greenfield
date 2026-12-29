Verdict: ACCEPT
4ceeb09915d4041f672b7c0dcb6743d1bec19022

The whole difference from main 0e3b8857dc and the record were read, with git only. No test was run. No must.

## What was asked
- **A hidden red, or a commit on main without its whole run.** No. The gate of a stopped quick run is red: the job that follows the full run must be green, and it is stopped. A full run that is stopped has no green result for any later rule to use; its reds and its unfinished jobs are read as such. The late night choice only concerns a commit that is on main already and that the queue ran whole, green, at its first attempt.
- **Stopping a run that is not its own.** No. The number comes from its own start of the full run, never from a list. The queue, main, a full run started by hand and a fork start none this way. Only the list of runs is searched, and only to ask whether this branch has a newer run on another commit. The same commit again, a fork's branch of the same name, or a full run of 30 minutes or more: it goes on.
- **A rerun of an old quick run.** It starts a full run of its own. Stopped by hand while the branch is already further, it stops that one too. That is a full run of an old commit, so nothing is lost.
- **By hand, a lost machine, an error.** By hand: no newer commit, nothing is stopped. A lost machine never reaches the step. A list that cannot be read is asked six times and then nothing is stopped. An age that cannot be read ends the step before the stop.
- **"CI gate".** Still `always()`, only a comment was added. A test holds the condition and that a stopped run is red there. Whether it is required is set on GitHub, not in these files; its name did not change.
- **Rights.** No token got a new one. The job had `actions: write` already, and the branch name reaches the shell as a quoted variable.
- **"Proven" elsewhere.** The queue and main go through the same lines as before. An on-time night, and a night run again by hand, get the old answer. The late answer writes quick, not proven, so the scans and quick jobs must be green, and the next night on time still finds no full roll-up and runs full.
- **The tests.** The stop test runs the step's own shell text with invented answers, seven cases, both sides of 30 minutes. The night test covers the hour, red, unfinished, repeated and other runs. On the old files both fail because the step and the late answer do not exist, which is the right reason.

## Small, no round needed
1. If GitHub is late every night on the same commit, each of those nights is quick, not only the first. The queue ran that commit whole, so nothing is unproven, but the nightly net for tests that fail by chance is thinner. Whoever watches the nights should look for two notices in a row.
2. This branch and CI-ONCE-5 change the same places of `proven-reuse.mjs` and its test, and Git reports conflicts. Whoever joins them keeps both sets of imports and both sets of tests, and runs those test files once.

## First real case: what to look at
Push twice to a ready pull request, the second within 30 minutes. The first run's "Run full CI on the selected commit" must end with "is stopped: the branch is at" and the new commit, its gate must be red and not skipped, and the full run that was stopped must be the one whose number that job printed.
