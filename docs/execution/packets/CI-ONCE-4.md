# CI-ONCE-4: a red job is repeated by itself, and a push can be asked beforehand

Status: BUILT (tests green; the independent read asked for one cure, made below)
CI tier: pull request
Branch `packet/CI-ONCE-4` from `packet/BATCH-286` at 0d9effdda6. Only checks: no page, block, right, grant or migration.

## The case of 29 December
Full run 52495818653: two reds, both cured in test files, and then all jobs again. Replayed with the new rule on GitHub's own records (the later run hidden): SMALL, two test files (462 s) and the job `postgres-composed-relation-install`.
| | Run again in full | Now |
|---|---|---|
| Jobs that run | about 900 | the 23 quick jobs and one more |
| Machine time | 7,857 minutes | about 280 |
| Wait | 56 minutes | about 25 (the long architecture tests decide it): about 30 saved |

## What changes
1. **A red job that only runs its files is repeated as the job it is.** ci.yml's 22 such jobs (and the two of "Stays full") have the condition "full, or named in `repeat`". Volume, memory, image, settings and limit are therefore those of its own job: it is the same job. The database container is started by the test itself (`test/helpers/postgres.ts`), not by the job.
2. **No list by hand.** Which job runs which suite is read from ci.yml, package.json and the `postgres-suite` tags. A step beyond fetching, installing, one suite and keeping evidence makes the job "cannot be repeated alone", with the step named.
3. **Seconds.** A repeated job has a machine of its own and does not count for the 1,500 s. A changed file of a named suite has no stated time (it counted as 180 s), so its whole suite runs in its own job. The longest, advancement, took 1,420 of 1,800 s: 79 percent, just under the 80.
4. **A job that ran nothing** (download failed, or skipped) is repeated by itself, whatever its steps.
5. **Language coverage** is skipped when a unit test is red. It is now repeated with the integration, agent and contract tests that it reads; 400 s are counted for these.
6. **The roll-up** asks for every repeated job: its success, its evidence and each of its files. An unknown job, or a condition that names another job, is refused.
7. **The download.** Tries 1 and 2 as before, but a crawl is cut after 30 s; 3 by the archive; 4 without the speed rule, 140 s. A slow machine is through in 310 s; the longest job leaves 380, so more than 60 s remain for the checkout. A try that is fast but long is not cut, as before. `whole` history keeps its own way.
8. **`node .github/scripts/pr-narrow-reuse.mjs --ask <pr>`** answers FULL, SMALL, QUICK or WAITS, with the reason. It merges local HEAD with main in a scratch worktree and asks that merge's own scripts. GitHub is read through `gh`; the script never holds the token. It does not move `origin/main`, takes its worktree away also after Ctrl-C, and says of a fork that it cannot tell.

## The read (REVISE at e3e00044eb, one must), cured
The step "Run the selected node tests" did not get `CI_REPEAT`, so with `node-suites` repeated it ran agent tests that the roll-up did not expect, and the run was red for nothing. It gets it now. A test lets the step and the roll-up each choose with what ci.yml hands them; without the line it is red.
The small points named with it are in 7 and 8 above. Left as they are: a red language coverage or observability job that did run, and the guide's words on a lost download.

## How each road proves the commit
- Tries 1, 2, 4: Git asks for the commit by its name, checks every object against its name, and checks out that name.
- Try 3: Git brings the commit and its folders in the same way (0.5 MB). The archive's files are written into Git outside the workspace, and the tree they make must equal the tree the commit names. Only then does Git check it out. Other files, or none: nothing reaches the workspace and try 4 begins from nothing.
- Tried on the real merge 23713868567e with tries 1 and 2 made to fail: right commit, clean, complete, 17 s.

## Counted, the last 30 finished full runs (27 to 29 December, 24,045 jobs)
Reds that made the next small push run full:
| What | Runs | Now |
|---|---|---|
| Language coverage skipped by a red unit test | 3 (52237424642, 52316942180, 52470684944) | cured |
| Commercial suite | 2 (52372048436, 52470684944) | cured |
| Relation install suite | 1 (52495818653) | cured |
| Operations browser | 1 (52372048436) | cured |
| Browser runner | 1 (52211352259, stopped) | cured |
| Shard 1, "Check schema drift" | 1 (52401791579, stopped) | stays full |

The five finished runs among these took 51, 50, 54, 64 and 56 minutes: 275 in all. That is the most a repeat could cost, not a loss measured: not every cure was tests only, and run 52470684944 had 21 red shards, more than 25 minutes of files, so it stays full.
Downloads: 81 jobs were cut at least once, 109 cuts in all (61 once, 13 twice, 6 three times, 1 four times). One ended red (52283259515, shard 189); shard 78 of run 52505655511 came after these 30. Counted from the length of the step; three logs read, all three agree.

## Stays full
Shard 1, also when only its download failed: it is part of a matrix and checks the schema as well. A red observability job, compiler/integration/agent job or language coverage job that did run. A roll-up that is red alone. Observability had no red in the 30 runs.

## Gates
- `pr-narrow-reuse` 33 of 33, `ci-checkout` 12 of 12, `pr-records-reuse` 19, `proven-reuse` 10, `ci-tiers` 17, `main-push` 8, `test-reachability` 25: green. Typecheck, ESLint, Prettier, `regen-shared --check` and the expected-red check: green.
- Tests asked for: a red suite alone; with a red shard; with a product change; with a helper that reaches it; a suite with a step of its own; a stopped job; a second attempt. All there.
- `repository-hygiene`: one test red here ("matrix lock and legacy-process waits"), because this machine has no Docker. Everything else in it is green.

## Not checked
- No live run has used it: the change of ci.yml itself makes the first run full. The condition with `repeat`, and language coverage reading a quick run's evidence, are first seen in a real small run.
- Try 3 on a machine that GitHub really serves slowly.
- A changed browser file whose own job is also repeated runs twice, except the Customize journeys.

## Decisions
- The order allowed a suite beside the architecture job when it fits. It always gets its own job: one way instead of two, and no guess about its time.
- No expected-red control: none of the five areas. Normal tests only.
