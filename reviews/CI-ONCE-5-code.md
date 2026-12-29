Verdict: REVISE
b9a17cc2b1535c3d8ca068229e04883ebd450619

Read with git only; no test was run. One must. The rest holds.

## Must
1. **"Once only" does not count a stop in the full run, so two stops of the same job can pass.**
   `clock` is filled only from the small runs (`event=pull_request`). The full run and the queue run of the same files are not asked.
   - Case: in the full run a database suite is stopped at its 30 minutes. The pull request is reopened. The small run repeats that suite, and it is stopped again. Reopened once more, it is green. The red full run is passed over because the small run came later; the stop in the first small run counts as the first. Answer: proven. Before this change it ran everything.
   - That is a second stop by the clock of the same job on the same files, which the order sends to a full run. It is also how a hang caused by the change itself, one that comes and goes, would look.
   - Cure: before a stop in a small run is excused, also look at the full runs of each head on the walk and at the red queue run of these files. If one of their jobs was stopped at its limit, refuse. A shard stopped there is repeated in the selected-tests job, so do not compare names only. `limitOf` gives the limit of a small run (60 minutes for the node suites, 25 in a full run); the rule that `pr-narrow-reuse.mjs` has already fits better: a job cancelled in a full run that ended as `failure` ran into its limit.
   - Tests: a stop in the full run, a stop in the small run, then green: refused. A failed test in the full run, one stop, then green: taken.

## What was asked
- **A failed test, a file at its own limit, a crash.** Each is told as `not ok`, also when indented, and refuses. A failure that waits behind another file or test is covered: files in turn and no tests side by side, or the closing count. One gap stays and the record names it: the test that was going at the stop.
- **A hang.** One that always comes stops the later run too. One that comes and goes can pass once, today also after a full run. With the must cured it is really once.
- **An unreadable log.** Missing, empty, or without the stop line: red.
- **Can a branch dress up its red?** Not by names or printed lines. Times and step ends are GitHub's, names and limits come from the one ci.yml, printed lines get "# ", browser steps are never taken, and a second error line refuses.
- **The later run.** Begun after the stop, first attempt, every job and step that ran before is there once and green. Right.
- **Other ways to "proven".** Their conditions are the same as before. The only other change makes it stricter: a second stop in a replaced run now refuses. The words of a refusal are longer.
- **The two runs of 29 December.** They stand as recorded: 55 minutes, eight steps without an end, no log. They stay red, for the reason given. So this change would not have saved that hour, and the record says so.

## Small, no round needed
- Cheap help against a hang: the log has a time on each line. If the step had been silent for a long while (say ten minutes) before the stop, call it a doubt.
- Side-by-side tests are looked for in the test files only, not in a helper they use. No helper sets it today.
