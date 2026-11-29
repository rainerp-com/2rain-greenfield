# MERGE-QUEUE-1 · GitHub merge queue on main (design note, gate packet)

Status: DESIGN (Critical: CI and merge gates). Owner-approved in principle (2026-11-28). Built after HOT-FILES-1, CI-12 and MAIN-PUSH-1 land; it depends on all three. No repository setting is changed by this packet; the settings in section 6 are for the orchestrator to apply with the owner's approval.

## 1. What it replaces, and what stays

Today a lane hands a packet branch to the orchestrator, an integrator builds `candidate/TRAIN-*` (two-parent `--no-ff` merges), dispatches one full run on the exact candidate SHA, runs `scripts/check-merge-window.mjs`, then fast-forwards `main`; MAIN-PUSH-1 skips the push run's full-only jobs on an exact-SHA match. That serialises every merge through one integrator and one 25-minute full run per train.

With the merge queue a lane opens a pull request from `packet/<ID>`, the orchestrator (or the lane, once the pilot passes) adds it to the queue, and GitHub builds the integration commit itself: `gh-readonly-queue/main/pr-<n>-<sha>`, main plus every PR ahead of it in the queue, plus this one. The full tier runs on that exact commit; when it is green GitHub fast-forwards `main` to exactly that commit. That keeps what the train enforced: a full green on the exact SHA main becomes, nothing on main that was not tested together, two-parent merges (merge method "merge commit"). It drops the integrator step and the per-train serialisation, and groups of up to N PRs test together.

Trains stay as the fallback (section 7) and for anything that needs an integrator by rule: migrations renumbered at merge, rung renumbers, and any merge whose fix is not the packet's own code.

## 2. CI changes (ci.yml, ci-selection.mjs, main-push-reuse.mjs)

1. `on: merge_group: types: [checks_requested]`.
2. Tier: a `merge_group` event is FORCED FULL in `ci-selection.mjs` (like `main && !mainPush` today). It never promotes: promotion dispatches a separate run whose checks would not report on the merge-group commit. `run-name` gives `CI full · <sha>` for merge_group so the run binds tier and SHA the way MAIN-PUSH-1 expects.
3. Concurrency: the group key for merge_group is `github.ref` (unique per queue entry); `cancel-in-progress` true (GitHub itself removes the branch when the group is invalidated).
4. A stable-named required check. The existing aggregate `Executed-file reachability (<tier> <sha>)` has a dynamic name and cannot be a required check. Add job `ci-gate` named exactly `CI gate`, `needs: [select, reachability]` with `if: always()`, which succeeds only when reachability succeeded AND, for `merge_group`, the tier was `full`; on `pull_request` it accepts the quick or promoted tier exactly as today's reachability conclusion does. A cancelled or skipped dependency fails it (fail closed).
5. `pull_request` runs are unchanged (quick, promoted to full on Critical or shared changes). They give the lane early signal; the merge-group full is the gate.
6. MAIN-PUSH-1 reuse: `decideReuse` also accepts `event === 'merge_group'` with run-name `CI full · <sha>`, conclusion success, `head_sha === pushed sha`. The push that follows a queue merge then skips the full-only jobs (quality, architecture, scans still run), same as after a train.
7. Jobs that read `github.event.pull_request.*` (quality's `BASE_SHA`, promote's `PR_NUMBER`): for merge_group the base is `github.event.merge_group.base_sha`; checked per job.
8. `main-evidence.yml` (controls of changed manifests on push) is unchanged: it runs on the push to main after the queue merges.

## 3. check-merge-window

The queue path does not push main from a lane clone, so `check-merge-window.mjs` is not in it: its three checks (exact full green on the integration SHA, first-parent chain ends at current main, one window owner) are enforced by the ruleset (required `CI gate` on the merge-group commit; the queue builds on current main; the queue is the serialisation). The script stays for the train fallback and gains one line: a candidate whose chain contains a `gh-readonly-queue` merge is refused (no integrator re-merges a queue commit by hand). `merge-window.txt` stays the train owner file; it does not gate the queue.

## 4. Records move into the PR

A packet's record (`docs/execution/packets/<ID>.md`, rule 25, about 15 lines) is committed on the packet branch, so it lands with the PR; there is no separate integrator record commit. The PR body is the record's first lines plus the evidence URLs. Ledger rows (`docs/execution/ledger.md`, one shared file) are NOT written in the PR: two queued PRs would conflict on the same append point and the second would be ejected. The orchestrator appends ledger rows for merged PRs in a docs-only batch commit (rule 22: rides the next merge). Recorded as the narrower choice: per-packet ledger files would remove that step but change the records contract; not now.

## 5. Number collisions with no integrator

BUILD-MODE-2's renumber scripts run at merge time by an integrator; the queue has none. Two queued PRs that take the same migration number or reader rung must fail LOUDLY in the merge group, and the second PR is ejected; its lane merges main, runs `scripts/renumber-migrations.mjs` / `scripts/renumber-rungs.mjs`, pushes, and re-queues.
- Rungs: `test/unit/reader-rung-registry.test.ts` (HOT-FILES-1) refuses two constants of one family on one rung. Loud.
- Migrations: the loader refuses a duplicate number or a gap (to verify in the build: a control that puts two `0084_*.sql` in one tree must red in the merge group's quality or PostgreSQL job, by name).
- Coverage decisions and PostgreSQL suite tags are per-file since HOT-FILES-1, so two PRs do not textually conflict there.
Until the build proves the migration case, PRs carrying a migration use the train fallback.

## 6. Settings for the orchestrator to apply (owner approval; this packet changes none)

Branch ruleset on `main` (Settings > Rules > Rulesets, target `main`, enforcement active):
- Require a pull request before merging: yes; required approvals 0 (lanes and orchestrator are the reviewers; Fable results are recorded in the PR).
- Require status checks to pass: `CI gate` (from workflow CI); "require branches to be up to date": off (the queue does this).
- Require merge queue: merge method MERGE (merge commit), build concurrency 5, minimum group size 1, maximum group size 5 (build mode; the train cap is already lifted), wait time 5 minutes, status check timeout 60 minutes, "only merge non-failing pull requests" (ALLGREEN).
- Block force pushes and deletions on main.
- Bypass list: the orchestrator's account (repository admin role), so the train fallback can still fast-forward main after `check-merge-window`. Nobody else bypasses.

## 7. Pilot and fallback

Pilot on two non-Critical packets that are ready at the time (no migration, no rung, no money path). The orchestrator opens their PRs and queues them together; success = both merged by the queue, `CI gate` green on the merge-group SHA, the push run reused it (MAIN-PUSH-1 summary line), records landed in the PRs. Any failure that is not the packets' own red: dequeue, merge them by train as today, file one line. After the pilot: lanes open their own PRs (AGENTS.md section 5 and the lane rules text in the repo are updated by this packet to say so; `/home/rvham/2rain-missions` lane prompts are the orchestrator's).

## 8. Expected-red controls (silent-harm claims only)

1. merge_group runs quick: mutate the forced-full branch in `ci-selection.mjs` -> a unit test reds.
2. `CI gate` passes on a skipped/cancelled reachability: mutate its `if`/result check -> the workflow test reds.
3. Reuse accepts a merge_group run at a different SHA or a quick run-name -> `decideReuse` test reds.
4. Duplicate migration number passes (section 5).

## 9. Questions for the design read

Q1. Is forcing full on every merge group right, or should a docs-only group run quick (the queue cannot merge on a quick-only required check unless `CI gate` accepts quick for docs-only ranges)? Recommended: full always in the pilot; revisit after measuring.
Q2. Admin bypass for the train fallback vs. removing direct pushes entirely. Recommended: keep bypass until the pilot passes.
Q3. Group size 5 vs 3 (a red group re-tests the PRs ahead; larger groups waste more on a red). Recommended: 5 in build mode.
