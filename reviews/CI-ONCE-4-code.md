Verdict: REVISE
e3e00044eb8d6c2d099df7701658d19d971a6d06

Read with git only; no test was run. One must: a run that breaks, not a hole. Nothing unproven was found to turn green.

## Must
1. **The selected-tests step and the roll-up can name different files, and the run is then red for no reason.**
   `quickSelection()` now leaves out files that a repeated job runs itself. It knows them from `CI_REPEAT`.
   ci.yml gives `CI_REPEAT` only to the `reachability` job, not to the step "Run the selected node tests" in `node-suites`.
   - Case: a red unit test skips language coverage (3 of the 30 runs counted, the most frequent case), so `node-suites` is repeated. The cure touches or reaches one of the 8 `test/agent` tests and one more selected test, for instance a database test.
   - The step runs both files. The roll-up expects only the other one and refuses: "Observed argv mismatch for quick-node".
   - A new push or a reopened pull request chooses the same files and is red again, while `--ask` says SMALL.
   - The same happens with the observability tests when that job is repeated after a lost download.
   - Cure: give that step `CI_REPEAT: ${{ needs.select.outputs.repeat }}`. Add a test that the step and the roll-up choose the same files with `node-suites` repeated, one agent test and one database test. The present test uses an empty file list and cannot see it.

## Can something turn green unproven? What was looked at
- **The gate.** A repeated job must be `success`; skipped, red, stopped or never started is refused. An unknown id is refused. A job that is not repeated must be `skipped`, and it was green in the full run that was read. The roll-up also asks for the evidence and every file of each repeated suite.
- **Names that changed.** ci.yml must be the same file in both runs. package.json and scripts may not change at all. A test that moves to another suite is run by its new place, and the red suite is still repeated.
- **Two reds in a row.** The next push starts again from the full run, with everything changed since. A second attempt runs full. A stopped job counts as not green. Of several runs of one commit the worst answer counts.
- **The queue.** It accepts the small run only with a green gate at its first attempt, after the red full run, on the same files and the same main. Its conditions did not change.
- **Reach of a change.** A changed helper brings every test that names it. Named in a script, the workflow or package.json, or reaching more than 60 files: full. A changed file of a named suite brings the whole suite. Language coverage is not repeated when it was green; no test leaves receipts for it today, so a changed test cannot change its answer. When one does, repeat it too.
- **By hand or from a fork.** `repeat` is not an input of the workflow (the order calls it one); it is an output of the select job and nobody can type it. A fork is refused before the lookup and runs full. The ids come from ci.yml, are plain letters and dashes, and are never put into a shell line.
- **The archive.** What runs is written by Git from its own objects, never copied from the archive. The tree must be equal first. Changed line endings, left-out or rewritten files, modes, links, submodules or half an archive give another tree, or a failed command, and try 4 begins from nothing. The repository has no submodules and no export rules.
- **The token.** It goes to curl through a pipe: not in the address, the process list or the log. curl does not send it on to the other server.

## Time
- 60 + 60 + 95 + 140 + 15 = 370 s is right for the limits that are set. Not in it: reading the archive's files into Git, and the checkout. With the longest job (1,420 s) that is 1,790 of 1,800 s: about 10 s to spare. The worst result is a red, not a false green.
- The other jobs have more room. The selected files stay under 1,500 s in a job of 45 minutes.

## Small points
1. `--ask` always clears its scratch worktree after an answer or an error, but not when it is stopped with Ctrl-C. Then `git worktree prune` is needed.
2. `--ask` touches no branch and no file of the user. It does move `origin/main` forward and leaves one loose commit. Say so in the guide.
3. `--ask` answers QUICK for a pull request from a fork, which runs full. Say FULL, or refuse.
4. A red language coverage or observability job that did run still sends everything again, although its whole job could be repeated as it is. That follows the order; it could go later.
5. The guide still says for a lost download "close and reopen". Add that a red of the repeat makes the queue run everything, also when only the download failed again.

## Does it bring the wait down?
Yes. In the case of 29 December about 900 jobs become the quick jobs and one more; the wait goes from 56 to about 25 minutes, because the long architecture tests decide it.
The least needed part is try 3: about one red in 30 runs, and try 4 alone would probably have cured it. It is safe and was asked for, so it may stay.

## The first real small run: what to look at
The change of ci.yml makes the first run full. That is right. In the first small run after it:
1. The select job's log: `narrow: true`, `notGreen` is exactly the list of reds of the full run, and `repeat` names their jobs.
2. Each job in `repeat` really ran its test step; the other full-only jobs are skipped.
3. The roll-up is green, and its number of artifacts is the quick ones plus one for each repeated suite.
4. If language coverage is repeated: it found the evidence of the unit and node jobs, and the integration, agent and contract steps ran.
5. In the queue: the run it names as proof is this small run.
