YOUR ID: CI-ONCE-4
A CURE IN A TEST REPEATS ONLY WHAT WAS NOT GREEN, ALSO WHERE THE RED JOB IS NOT A NUMBERED SHARD. AND ONE COMMAND THAT SAYS BEFOREHAND WHAT A PUSH WILL RUN.

Read AGENTS.md (its rules on runs), lane-briefs/CI-RULES-1227.md, .github/scripts/pr-narrow-reuse.mjs with its neighbours and tests. BASE: packet/CI-ONCE-4 from origin/packet/BATCH-286 at 0d9effdda6. Open no pull request; it lands with a later batch.

THE CASE, 29 December: full run 52495818653 was green in 899 jobs and red in two, both cured by a change in two test files. One red was a numbered shard. The other was "PostgreSQL composed application (relation install)": `"… was not green and cannot be repeated alone"`, so all 900 jobs ran again, about an hour.

DO
1. A red job that does nothing but run the files of one `postgres-suite` name (composed application, relation install, advancement, commercial, sales, inventory and the like) is repeated by running that suite's files, exactly as a numbered shard is. Read from ci.yml which job runs which suite; no second list by hand. A job with steps of its own that say more than its files stays "cannot be repeated alone", with the step named in the reason. Its needs (volume, memory, image, setting) must be those it has in its own job: say how you know.
2. The seconds it may take: the longest suite takes 1,420 s. The limit of 1,500 is for files run one after another beside the architecture job. If one suite and a few changed files go over it, run that suite in a job of its own beside the others rather than everything again. Keep every job under 80 percent of its time limit.
3. Other red jobs that were not repeatable in the last 30 runs: count them by reading (list, how often, minutes lost) and cure those that are as simple; name the rest.
4. `node .github/scripts/pr-narrow-reuse.mjs --ask <pr>` (or a script of its own): says for the local HEAD, without pushing, what a push would run and the reason. Read only, with the token `gh` already has; prints no token.
5. Nothing gets weaker: whatever is unclear runs full, as today. The gate, the queue and the roll-up ask the same. Tests for each: a red suite job alone; with a red shard; with a product change; with a helper that reaches it; a suite with steps of its own; a stopped job; a second attempt.
Record docs/execution/packets/CI-ONCE-4.md: minutes saved on the case above, what is not checked. Status: BUILT, "CI tier: pull request", first line of the commit CODE FINAL CI-ONCE-4. One independent read follows (it is a rule of the checks).
Never the advisor tool. Push often, never to main, never forced. End commits with: Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

## ONE POINT MORE, 29 December 11:15Z
6. THE DOWNLOAD. In full run 52505655511 shard 78 was red without running a test: "GitHub did not deliver … in four tries". Each try was cut by our own rule (less than 500,000 bytes a second over 60 seconds) and began from nothing, once with 475 bytes still to come. One such red costs a push and its wait. Count in the last 30 full runs how often a download was cut and how often it ended red. Then cure it so that a slow machine still ends well inside its job's limit: for instance the first two tries as today, the third by another road (the archive of the commit from the API, checked against the commit's tree before anything runs) and the last without the speed rule but with a time of its own. What runs stays exactly the commit that was asked for: say how it is proven for each road. "whole" history (the secret scans) keeps its own way.
7. A job that was red ONLY because of the download is told apart in the narrow rule: it ran nothing, so it is repeated by itself.
