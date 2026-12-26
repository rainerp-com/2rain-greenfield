Verdict: ACCEPT
1dc86f233162253c39dc2636dc9e1d554ac7ade9

Reread of the difference from 5084ff57c. By reading; nothing was run. The three points are cured and nothing new blocks.

| Point | Finding |
|---|---|
| 1. Short names | Both stand in full. The guard walks every suite outside the whole-history jobs and names the file and the full commit. Its one exception, `79fdcdac3` in `booking-slot-ui.test.ts`, is a label compared with a recorded fixture; no git call sees it. |
| 2. Second download | `one` now fetches `+$CI_COMMIT:refs/remotes/origin/ci-commit`. The test runs the action's own fetch line after the step and refuses any object sent, for `one` and `whole`. |
| 3. Quick selection | `test/architecture/` is left out, with a test. |
| Tested commit | The ref cannot change it: the step checks out `$CI_COMMIT`, the action checks out its own `ref`, both by SHA. A branch named `ci-commit` cannot get in, because `one` fetches no branches. |
| Token, permissions | One line of code and one comment differ in `.github`: the fetch line. Token, `permissions`, `ref`, pinned action and depths are untouched. |

## The measuring full run, before it lands (full tier, on this branch with main merged)
1. The whole run green with the same number of jobs as main; the reachability proof and `ci-gate` green, no job skipped that main runs.
2. Shards 499 and 123 green: each fetches its older commit by the full name.
3. In three jobs of kind `one` (a shard, a unit part, a browser job): the action's log says nothing of "Deleting the contents" or "recreated", and its fetch shows "Total 0" or no objects.
4. `quality`, `architecture`, `security`, `select`: the second fetch brings nothing. 5. The time of both steps together, median and longest, over all jobs, beside main's 34 s and 232 s; and how many jobs needed a second try.
Then one pull request or queue run shows the merge commit case; the queue run of its own batch does that.

## Order with CONTROLS-TRIM-1 (local 8d4de293d, not on origin)
No file in common, and the two merge without conflict, so either order works. CI-CHECKOUT-1 first: it stands alone, and each later run gains from it. CONTROLS-TRIM-1 after it, on main merged again: it is 1,230 commits behind, and its last commit says that two of its test files never ran. Not in one batch, so that a red run has one cause.

## Owed in the record (no further read)
- It is unchanged since the first read: 43 older commits, not 41; the counts per shard again (499 and 123 now fetch one more); why the action finds the commit (the ref); the gates on this tree; this verdict and SHA.

---
Verdict: REVISE
5084ff57cd4566f2746787a7f30c1d76bd485462

First read, of origin/main...5084ff57c. By reading; no project test and no workflow was run. The source of `actions/checkout` was read on GitHub at the pinned commit 11d5960a3, not from memory. One git question was tried in a throwaway repository of two commits (git 2.43, `file://`), since deleted.
Security and the tested commit are right. Two points block: two database shards would always be red, and the new download does not spare the action its own.

## Blocking
1. **Two tests name their older commit in short form, so nothing fetches it.**
   - `test/postgres/address-connector.test.ts:38` holds `'eda6d12f'` (shard 499). `test/helpers/date-time-field-suite.ts:26` holds `'8e811d81'`, used by `date-time-field-preceding-and-ceiling.test.ts:67` (shard 123).
   - The walk takes only 40 characters, and git cannot fetch a short name. `requireCommit` then stops both tests, in every full run and in the queue. Loud, never a quiet pass, but the batch cannot become green.
   - Cure, two lines: `eda6d12ffc4d38ba84146b712c3bbeed1eabb729` and `8e811d817c0b1d23044e53b832d683eb4bf8b45a` (both are in this branch's history).
   - Guard, a normal test in `ci-checkout.test.ts` (that job has the whole history): no quoted text of 7 to 39 hex characters in a reached file may resolve to a commit.
   - I followed the revision of every `withArchivedCustomizationRuntime`, `requireCommit`, `readArchivedJson` and `git show` call outside `test/architecture`: these are the only two. `'HEAD'` (address-connector:413) works in one commit.
2. **In every `one` job the action downloads the whole commit a second time, with its old three tries.**
   - The step fetches the commit without giving it a ref, and leaves HEAD detached. Git offers a server only what its refs hold. The action's own `fetch --depth=1 origin <sha>` therefore sends `want` and no `have`, and gets everything again.
   - Tried: second fetch "Total 4" (all objects) without a ref; "Total 0" with one. The packet trace shows the missing `have`.
   - So about 57 MB travels twice, and the failure this piece is for (run 51958508847: the action's three tries all too slow) can still redden any of about 650 jobs. The comment "actions/checkout then finds the commit there and keeps it" is true of the directory, not of the download.
   - Cure, one line: in `one`, fetch `"+$CI_COMMIT:refs/remotes/origin/ci-commit"`. The action's `--prune` leaves that ref alone, because it names a commit and no branches. The older commits then also come as a difference.
   - Test: after the step, run the action's own fetch line and assert that it offers a `have`, or transfers 0 objects.
   - `whole` is right as it is: its branches are refs, and the second fetch brings nothing.

## Cure in the same round (does not block alone)
3. `older-commits.ts quick` walks every selected file, also `test/architecture/*`, which `node-suites` never runs. `evidence-on-demand.test.ts` holds the invented `0123456789abcdef...`; a quick pull request that touches that file asks GitHub for it four times and is red. Cure: leave out `test/architecture/` in `suiteFiles('quick')`, as `quick-ci.ts` does.

## Judged
| Question | Finding |
|---|---|
| Token | Step `env` only, masked by GitHub; built by the shell's own `printf` through a pipe, handed to git by environment. On no command line, in no `.git/config`, gone when the step ends. |
| Token after that | As before: the action keeps its own credential in the jobs that did not switch it off; `select` and `ci-gate` still switch it off. Not made worse. |
| Permissions | None changed. `promote` and `fail-fast` (`actions: write`) still have no checkout. |
| Injection | `DOWNLOAD` holds no `${{ }}`; the commit comes by environment, always quoted. No branch name is used. `merge_sha` needs write access and is checked in `select`. |
| Forks | Read-only token, same address; the merge commit is asked for by its SHA. Same as before. |
| Right commit | Step and action use the same expression in all jobs, `select` and `ci-gate` their own; the test compares them. The action still checks out `ref` itself, so the step cannot change what is tested. |
| Missing commit | `git fetch` or `git checkout` fails, the step is red, nothing after it runs. |
| Four failures | Red, with `::error::GitHub did not deliver <sha> in four tries. Run the failed job again.` `quality` then does not count as a broken build, so `fail-fast` does not cancel the run. |
| Quiet skips | None found. No test skips because a commit is absent; `git show` and `git archive` throw. I saw no reader call wrapped in a catch or `rejects` (searched in the six lines before each call). |
| Other git uses in one-commit jobs | `git grep`, `ls-files`, `status`, `rev-parse HEAD` (g16-linked-reads-s2, link-set-later, staff-customize, zone-data-entries, new-change-kind, publish-path-breadth, order-entry-fixture) need no history. security-scan-contract, remerge-packet and regen-shared build their own repositories. |
| `origin/main`, `merge-base`, `HEAD^1` | Only in `select`, `quality`, `architecture` and `security`, which keep the whole history. `releaseFilesOnMain` answers "none" without `origin/main`, but only `build:app-release` calls it, and no job does. |
| Commits in json or md, tags, parts | None read by a test outside architecture. A miss would be loud. |
| Invented commits | None in the walked suites; every full SHA there is in this branch's history. |
| Reruns, caches | Fresh machine, same SHA; no cache in this change. |
| CONTROLS-TRIM-1 | Read at 8d4de293d (local branch; it is not on origin). In `.github` it edits only `main-evidence.yml`; no overlap. This branch merges with main 2d971abc5 without conflict. |

## Watch in the first real run on GitHub
- Shards 499 and 123 green.
- In a one-commit shard, "Check out repository" says nothing of "Deleting the contents", and its fetch receives next to nothing (a second or two, not six).
- `security`, `quality`, `architecture`: the second fetch is short.
- `node-suites` and `browser-rules`: the older commits arrive in one try.

## Filed
- The environment block of every step now prints the 25 lines of `DOWNLOAD`; longer logs, no secret in them.
- The count of 41 older commits in the record leaves out the two short ones. "Then finds the commit there" needs the words of point 2.
- `merge_sha` as a branch name worked by hand before and is now red; `select` refused it already.
