Verdict: REVISE
2e240ddf7942099212d47eee61a9d12daaac6f0b

Full review of 25 December 2026 against today's ci.yml (base e0a729090). One blocking point with a one-line repair. Everything else asked about held. The step cannot act in the merge queue, so the point below can give a wrong green on a pull request, not a bad commit on main.

## Blocking

**B1. The commit now under test is never compared with the commit the source run tested.** `.github/scripts/pr-records-reuse.mjs:268-272` (and `:309-310`).
The script proves two things: the commits between P (the earlier head) and H (the new head) touch only records, and the source run tested merge(base, P). It then assumes merge(base, H) differs from that only in records. Nothing checks it, and git's rename handling breaks it.
- Case, run with the real script in a scratch repository: main moved `docs/execution/packets/A.md` to `test/fixtures/A.txt`. The branch started before that move and has a code commit P with a green full run on this same base. Then H edits one line of `packets/A.md`. Git carries that edit to the moved file. Answer: `reuse: true`, while the difference between the tested tree and the tree now is `M test/fixtures/A.txt`. A file that is not a record changed, and the full tests were skipped.
- Why it blocks: the owner allowed a skip only when nothing but records changed. Here something else did, and the summary still says "Records-only change".
- How likely: small. `git log -M` shows no record ever renamed on main, and the queue would still run everything. It also needs GitHub's own merge to follow renames as git does, which I did not test. It blocks because it is the one place where the gate goes past the owner's line, and the check is cheap.
- Repair: before `return { reuse: true`, refuse unless `recordsOnly(git, <expectedTree of the source>, 'HEAD')`. The tree already exists locally, because `merge-tree --write-tree` wrote it. I tried this line on a copy: the case above refuses, and the ordinary case still reuses.
- Test and control: add the case above to `pr-records-reuse.test.ts`, and a control that removes the new line and expects that case to be reused.

## Smaller points

1. `recordsOnly` (`:57-66`): `git diff` obeys `ignore = all` in `.gitmodules`, so a commit with a record edit plus a moved submodule pointer counts as records only (shown in a scratch repository). There is no `.gitmodules` today and CI fetches no submodules. Add `--ignore-submodules=none` in the same edit.
2. The record lists "a red queue run is listed under its branch name" as not proven. It is: the script's own query for `gh-readonly-queue/main/pr-352-3db23f6e2...` returns three runs, two of them red (51123316471, 51132838584). The record can say so.
3. Once the queue was red or cancelled for a pull request on a base, that pull request never reuses on that base, even after a repair and a new green full run. PR 352 and PR 368 would have been such cases. Safe, but say it in the record, so nobody hunts for a fault.
4. Web surface contracts (`test:contracts`) are also skipped on a reused head. The owner's list in the record does not name them. The guard does scan that file, and it reads no record.
5. Off switch: the record says to take the step out. The new tests require the step, so that edit also needs test changes and a full pull request. For one pull request, any commit that changes a non-record file forces the full run. A repository variable in the step's `if:` would be a faster switch; optional.
6. The source is tied to base and commit, not to the pull request number. A second pull request opened from the same commit on the same base can use the first one's run, and does not see the first one's red queue run. Same tested code, so harmless.
7. `repositoryGet` has no time limit and the select job has no `timeout-minutes`. A hanging GitHub API delays the run (Node gives up after about 5 minutes per call) and then runs full. Never green, only slow.

## The seven claims

1. Event: holds. The step's `if` and `eligibleEvent` both refuse the queue, main, forks and dispatches, and `ci-gate.mjs` refuses a quick tier in the queue as a third stop.
2. Records only: holds commit by commit. Tried: other case, `.MD`, `%2F`, a folder named `Z.md`, a path that only ends the same, executable, link, type change, record plus code: all refused. Open: point 1 above.
3. Same base, same code: the source side holds. For PR 371 both merge commits are still readable, with the right parents, and both trees equal the local `git merge-tree`. The new side does not hold: B1.
4. Complete green source: holds. My own YAML reading of ci.yml gives 37 jobs and 499 names. The script's list equals the live job list of run 51693798008 name by name and result by result (497 green, 2 skipped). No `continue-on-error` in the file. Red, cancelled, unfinished, second attempt, missing, extra, renamed or skipped all refuse.
5. What still runs, who judges: holds. The roll-up waits for every job except itself, `fail-fast` and the gate, and refuses a missing or unknown one. The last main push (run 51703147256) already ran in this same quick shape: 17 green, 28 skipped, gate green.
6. Guard over full-only jobs: holds. My own search of PostgreSQL, integration, agent, browser, helper, script and package files found the records named only in comments, in help text and in the three known readers, which run in quality or by hand. Architecture, unit, compiler, quality and the scans run again on the new head.
7. Errors: holds. API failure, short or endless listing, unreadable event, missing commit and git error all give the normal full run.

## Controls

30 entries: every `original` occurs exactly once and every named test exists once. I applied the 19 that change the reuse script to copies and fed them invented inputs. Each time the real script refused and the changed one reused (`event-file`: threw). The other 11 I checked by reading, and each reaches its own message. No control is stale.

## Checked otherwise

- Permissions of the select job are unchanged (`contents: read`, `actions: read`). No branch name, title or record text enters a shell line; the answer is printed as one JSON line.
- Expired artifacts do not matter: the source's artifacts are not used, and the quick reachability job uses its own.
- Two pushes close together: an unfinished source refuses, so the new head runs full.
- PR 371's fixture agrees with the live API on ids, titles, heads, parents, trees and job results.

## Not checked

- No suite was run, by instruction: the lane's 16/16, 447 of 452, and typecheck are its own numbers. There is no pull request or CI run of this branch yet.
- The step inside GitHub with the job's own token. The first real use shows it; that can be this packet's own pull request, once its first full run is green.
- Whether GitHub's test merge follows renames exactly as git does (see B1).

## How the lander script should wait

What the checks of the head look like:

| | normal | run reused |
|---|---|---|
| "CI full ..." run at this head | yes, 499 jobs | **none, and none will come** |
| "Run full CI on the selected commit" in the pull request run | success, after the full run | skipped |
| Reachability job in the pull request run | skipped | "Executed-file reachability (quick <merge>)" success |
| Quality, 5 unit parts, walkthroughs, compiler, architecture, 5 scans | skipped there, run in the full run | success there |
| "CI gate" of the pull request run | success | success |

The run title says "CI quick" in both cases, so it tells nothing.
- `land-pr.sh` works as it is: it waits for "CI gate". `green-then-land.sh` and `watch-pr-end.sh` do not: they wait for a "CI full" run at the head, which never comes (150 rounds of a minute), and then stop with "not green". `finish-269.sh` ends in the same call.
- Wait like this: take the `pull_request` run of the exact head and wait until "Select CI tier and covered tests" is done. Read its log line `{"reuse":true,"runId":N,"previousHead":"P",...}`. No such line, or `"reuse":false`: wait for the "CI full" run as today.
- If reused, check four things: run N is completed, success and attempt 1; its title is "CI full · " plus the `mergeSha` of the same line; `git diff --name-only P H` lists only `docs/execution/packets/*.md`; the records cite N. Then wait for "CI gate" success of that pull request run, check the head has not moved, and enqueue.
- Never read "no CI full run" alone as reused. Right after a push it is also missing in the normal case.

---
Earlier review, of f57106536 (20 December 2026), kept below. It does not cover this commit.

VERDICT: ACCEPT f57106536

Delta confirm of origin/packet/CI-SPEED-3 at f57106536 against the head I read before (6aefa19be; that review is CI-SPEED-3.r1.md). Read-only (git diff / show); nothing was executed and no GitHub call was made. The owner still decides whether it lands.
All five findings of r1 are closed, the new controls are genuine, and nothing new is reachable from the merge queue. Three notes below, none blocking.

## r1 findings

- F1 closed. `test/integration/` and `test/agent/` are no longer treated as quick (`pr-records-reuse.test.ts`, `QUICK_DIRECTORIES`), and the test now asserts that both are in the scanned set. The two smaller gaps are closed too: a full-only file that walks `docs/` or `docs/execution/` is an offender (`WALKS_DOCS`), and so is one that imports a record reader living in a quick directory (found by scanning, with `record-claim-fidelity.ts` asserted present). The record's sentence is corrected.
- F2 closed. The commit lookup now requires `tree.sha`, and every bound run's tree must equal `git merge-tree --write-tree <base> <P>` (`pr-records-reuse.mjs:196-225`). A mismatch refuses outright (it does not move on to another candidate).
- F3 closed. Listings are read page by page; more than 10 pages, or a listing that is not an array, is an error and runs normally (`:161-174`).
- F4 closed. New expected-reds for the ci.yml blob check, the run-head binding, the second parent, and the not-outvoted rule.
- F5 closed. The event file is read inside `decide` under its own guard; missing or garbage means "run normally" (`:265-275`).

## The questions asked

- Same base, P and merge settings as GitHub: base is `pr.base.sha` and P is the walked candidate, the same two commits the parent check already binds, and the checkout was verified to be the merge of exactly that base and head. The merge itself is the runner's git with default settings, which is not guaranteed to match GitHub's own merge in every corner (rename detection, attribute-driven merges). Any difference can only make the trees unequal, which refuses and runs the normal full CI. There is no way for a difference to make a wrong tree look right.
- Every failure falls back: a conflict or any git error throws and is caught by the one guard around the lookup; a missing tree, a missing object, an old git, an API error, too many pages, too many commits, an unreadable event file all end in `reuse: false`. Tested for merge-tree failure, missing tree, HTTP errors, endless listing, missing and garbage event file.
- Paging: correct; the red-on-page-2 case and the page limit are both tested.
- Controls genuine and not stale behind another check: checked each new one against the code path. The older `same-base` control would have gone stale behind the merge-tree check (a moved base usually changes the tree); it now kills on a base moved by an empty commit, where only the base-SHA binding refuses. `second-parent` uses a twin head with identical content, `run-head-bound` a branch commit with the same ci.yml, `same-workflow` a real merge dispatched from a base with another ci.yml: in each, every other check passes, so only the mutated line stands between the case and a reuse. 20 controls, all on live assertions.
- Nothing new from merge_group: `ci.yml`, `main-push-reuse.mjs`, `ci-selection.mjs`, `ci-gate.mjs` and `main-push.test.ts` are byte-identical to 6aefa19be. The step still runs only on `pull_request`.
- No test weaker: the test file only gained cases and assertions; the one changed assertion (same-base kill) is stricter.

## A source run that was green for only some jobs, or had a job cancelled by a timeout

Safe. A run with a timed-out or cancelled job has a conclusion other than success, so its jobs are not even read and it does not qualify. It also blocks: any bound run of the same head on the same base that is not fully green refuses the reuse, even if another run of that head is green. A run that concluded success but skipped jobs (a quick or a reused run) fails the every-job check. So after a run like 50611346376, a records-only commit on that head gets the normal full run.

## Notes (not blocking)

1. Recovering from a timed-out source: a fresh dispatch does not help, because the red run stays bound to that head and is not outvoted. Re-running the failed dispatched run itself (same run, all jobs) is what makes that head reusable. Otherwise the next commit simply runs full. This is the conservative side; worth one line in the record.
2. A local merge that differs from GitHub's would silently stop the saving for that pull request (never a wrong green). If reuse seems never to fire, look at the "not the merge of base" reason in the select job log first.
3. The branch now also contains a merge of packet/BATCH-247 (product and test-helper changes outside this packet). I did not review those here.

## Not checked
- Nothing was run; the lane's counts are from its record.
- The real GitHub API shapes, and whether GitHub's merge always equals `git merge-tree` on this repository (see note 2).
- Whether the widened guard is green on the current tree (the `docs` literal pattern is broad; the lane reports it green).
- The BATCH-247 merge content.

## For the owner
It saves one full test run, about 35 to 60 minutes of waiting, each time a pull request's only new change is the note that records its test result.
The worst that can happen is that the saving quietly does not apply and the full run happens anyway; a wrong green tick now needs a future test that reads those notes in a way the guard does not recognise, and the merge queue would still catch it before main.
My recommendation is to land it.
