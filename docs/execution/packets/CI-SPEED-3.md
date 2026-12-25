# CI-SPEED-3 — a PR whose newest commits change only packet records reuses the green full run of its previous head

Status: BUILT (gates green in lane; full CI rides BATCH-270)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/CI-SPEED-3`: `f57106536` (accepted 20 December on batch 247), then `origin/main` `e0a729090` merged in (no rebase, no conflict). Critical: `.github/` decides when tests are NOT run. No migration, no permission or grant change (the select job keeps `contents: read` + `actions: read`). **The owner said yes on 24 December 2026 to this and nothing wider.**

## Start (what exists, what is missing, the slice)

- Exists on main: `main-push-reuse.mjs` reuses an exact-SHA full run for a push to main only. A pull request that adds one commit with the run's address to its record runs all 499 jobs again.
- Slice: one step in the `select` job, `.github/scripts/pr-records-reuse.mjs`, and `.github/scripts/ci-job-names.mjs`, which reads the expected jobs from `ci.yml`.
- Follow-ups (not built): `ci-selection.mjs` could itself refuse a dispatched `merge_sha` whose tree is not the merge; count after a week how often reuse fires. Seen, not touched: `scripts/check-merge-window.mjs` reads only the first 100 of a run's jobs, and the roll-up job of a full run is number 498 of 499; that errs on the side of refusing.

## For the owner, in plain words

- **Not repeated:** when the only new commits add or edit `docs/execution/packets/<name>.md`, the PostgreSQL, browser, performance, observability, language-coverage, integration, agent and web surface contract tests do not run again. The run summary names the run that already passed them.
- **Still runs on the new head:** quality (with the check of the record's `CI tier` line), all five unit parts, the walkthroughs, compiler tests, architecture (record claims) and the security scans. The merge queue runs everything on the commit that becomes main.
- **Worst case:** a future full-only test reads records in a way the guard does not recognise; the pull request shows green, the queue runs that test and refuses. One lost queue place, never a bad merge.

## The seven claims against today's setup (any doubt = the normal full run)

1. **Event.** Leans on `ci-selection.mjs` giving `full/true` and on the pull request event. Holds. Now also needs the pull request's number (claim 4).
2. **Records only.** Leans on git alone: single-parent commits from the new head back, each adding or editing regular `packets/<name>.md`. Holds. Round 2: a moved submodule pointer counts as a change even when `.gitmodules` says to ignore it (there is no submodule today).
3. **Same base, same code.** Leans on `inputs.merge_sha` in the title `CI full · <merge>`, the merge commit's parents and its tree. The source side held; **the new side did not, repaired in round 2**: the merge now under test is compared with the merge the source tested, and anything but added or edited records between them runs full. The case: main moved a record to `test/fixtures/A.txt`, the branch edits the old record, and git carries the edit into the moved file. Proven on GitHub: both merge commits of PR 371 could still be read after the pull request had moved on and merged, and both trees equal the local `git merge-tree`.
4. **The source is a complete green full run.** **Did not hold; rebuilt.** The hand-written name of the canceller job was old, so reuse would never have fired; a job missing from the list was not noticed at all. Now the expected names and results come from `ci.yml` itself (the source used the same file): exactly those jobs, each once. Missing, new, renamed, repeated, skipped or red refuses. Also refused now, since each hid a red run: a re-run (attempt 2 or later), a red run of an earlier head of the same code behind a green nearer one, a red, cancelled or unfinished queue run of this pull request on this base, an unfinished dispatch, a listing that shows fewer runs than it counts.
5. **What still runs, and who judges.** Leans on `reuseOutputs` (quick, no files) and today's job conditions. Holds. New test: the quick jobs are read from `ci.yml`; quality and architecture have no step that asks for the tier; the roll-up waits for every job and refuses a reused head when a quick job is skipped, cancelled or missing, or a job is unknown; `CI gate` refuses without the roll-up, and refuses a quick tier in the queue. No test may be mapped to a changed record, because reuse selects none.
6. **Guard over full-only jobs.** Its scan of files held (it takes every file outside the quick folders). It did not read `ci.yml`. Now the full-only jobs come from there, their own commands may not name `docs/` or the records, and every file a full-only producer names (all shards, browser, performance, observability) must be in the scan.
7. **Errors.** Holds. Added: a job condition, name or matrix in `ci.yml` of a shape the reader does not know throws, so the full run follows.

Records that cite a run: `check-record-ci-tier.mjs` runs in quality on every tier, so on the new head too; the queue still refuses `CI tier: pending`.

## PR 371, the decision that would have been taken

- **Head `46401ca8b`: no reuse, and that is right.** Its last three commits are records only, but they stand on the merge `33e1b8c10`. The earlier full run 51684533364 tested `66f1afd12`; between the two lie merges and test files (`customer-link-days.test.ts`, `LINK-DAYS-1.expected-red.json`). It was not a records-only predecessor, so the second full run 51693798008 was needed.
- **One more records-only commit on `46401ca8b`: reuse of 51693798008** (499 jobs: 497 green, 2 skipped as expected).
- Both answers come from the fixture `test/fixtures/ci-speed-3/pr-371.json` in the tests, and also from the live GitHub API, read only (the extra commit existed only in a scratch clone).

## Controls (`test/evidence/CI-SPEED-3.expected-red.json`, 32 of 32 red and restored here)

All names start with `ci-speed-3-`. Kept: `same-repository`, `regular-records`, `same-base`, `same-workflow`, `run-head-bound`, `second-parent`, `merge-tree`, `not-outvoted`, `record-readers-run`, `error-runs-normally`, `event-file`, `guard-full-only-readers`, `guard-integration`, `guard-agent`, `guard-docs-walk`, `guard-quick-import`. Re-pointed: `full-reachability`, `no-partial-source`, `every-page`. New: `missing-job`, `unknown-job`, `first-attempt`, `earlier-head-red`, `queue-red`, `short-listing`, `unknown-shape`, `roll-up-missing-job`, `tier-line-checked`, `no-record-selects-files`, `guard-workflow-command`. Round 2: `tree-under-test`, `hidden-submodule`.

## Gates (sandbox, Node 22.22.2)

- Round 2. Architecture suite, all 46 files, spread over four clones instead of one after another: 452 of 454 tests pass. The other 2 (`test-lock-observability`: a lease that cannot be written) need a user who is not root; they were red on `e0a729090` here too in round 1. `dependency-boundaries` 26/26 with a stand-in for `docker` (`fake-docker.sh` plus `ps` and the creation time; not committed).
- `pr-records-reuse.test.ts` 18/18 (both new cases red first), `main-push.test.ts` 6/6.
- typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red validate OK (6,921 entries). No PostgreSQL file touched, none run. No workflow dispatched, no pull request opened.

## Not proven before the first real use

- That the step works inside GitHub with the job's own token, and that skipped full-only jobs end in a green `CI gate` there. This packet's own pull request cannot show it before its first full run is green: `ci.yml` must be the same in both runs.
- Settled: GitHub lists red queue runs under the branch name (PR 352: runs 51123316471 and 51132838584). So after a red or cancelled queue run a pull request never reuses on that same base, even after a repair; that is meant, not a fault.

**At the first use the orchestrator looks at four things.** (1) The summary of "Select CI tier and covered tests" says "Records-only change since `<head>` ... already succeeded in run N". (2) Run N is green, attempt 1, and its title names the merge of this base and that head. (3) `git diff --name-only <head> <new head>` lists only `docs/execution/packets/*.md`. (4) Quality, five unit parts, walkthroughs, compiler, architecture, five scans, the reachability job "(quick ...)" and `CI gate` are green, the rest skipped. The queue's full run must then be green too; if it is red for a test the pull request skipped, take the `records_reuse` step out and file the case.

## Test it yourself

1. `node --import tsx --test test/architecture/pr-records-reuse.test.ts` — 18 pass.
2. `bash scripts/check-expected-red.sh --run ci-speed-3-missing-job` — `MUTATION_RED`, then restored.
3. On a pull request with a green full run, push a commit that changes only its record, and look at the four things above.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-SPEED-3","base":"e0a7290904ba4f3dc071da65e185dbc903223847","head":"afdb2706318050cb3ce0b74ded56f0a0d6734e8a","changedPaths":[".github/scripts/ci-job-names.mjs",".github/scripts/main-push-reuse.mjs",".github/scripts/pr-records-reuse.mjs",".github/workflows/ci.yml","docs/execution/packets/CI-SPEED-3.md","test/architecture/main-push.test.ts","test/architecture/pr-records-reuse.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/CI-SPEED-3.expected-red.json","test/fixtures/ci-speed-3/pr-371.json"],"symbols":[{"path":".github/scripts/pr-records-reuse.mjs","name":"lookupPrReuse"},{"path":".github/scripts/ci-job-names.mjs","name":"fullRunJobs"}]}
```
