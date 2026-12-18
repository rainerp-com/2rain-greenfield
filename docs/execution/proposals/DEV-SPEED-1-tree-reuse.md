# Proposal (not enabled): reuse one full matrix per identical tree

DEV-SPEED-1 item 4, for the orchestrator to decide. Nothing in `.github/` changes
with this document.

## What repeats today

A packet runs the full matrix (~138 jobs, ~23 min) up to three times on what is
usually the same tree:

1. **PR wrapper.** `pull_request` selects full (`ci-selection.mjs`) and the
   `promote` job dispatches `workflow_dispatch tier=full merge_sha=<PR merge
   commit>`; the run title binds `CI full · <merge_sha>`.
2. **Merge queue.** `merge_group` always selects full on the queue commit
   (`gh-readonly-queue/...`), whose first parent is the queue base.
3. **Main push.** Already deduplicated by MAIN-PUSH-1: `main-push-reuse.mjs`
   skips the full-only jobs when a successful full dispatch or queue run exists
   at the **exact SHA**.

When the queue base equals the base the PR merge commit was computed on (one
PR in the group, main unchanged since the PR run), the queue commit and the
PR merge commit are different commits with the **same tree**: same files, same
workflow, same lockfile. Run 2 then re-executes run 1 on identical inputs.

## Proposal

Extend the MAIN-PUSH-1 lookup from "same SHA" to "same tree", and apply it to
the queue run too:

- In `select`, for `merge_group` (and for main push), compute
  `git rev-parse <sha>^{tree}`.
- Look up completed, successful CI runs of `ci.yml` whose title is
  `CI full · <tested sha>` (the dispatch binds the tested commit in its title
  already) and whose tested commit has that same tree hash
  (`git rev-parse <tested sha>^{tree}`; the commit is fetchable because it is
  the PR merge ref). Require, as MAIN-PUSH-1 does, the reachability job
  `Executed-file reachability (full <sha>)` to have succeeded in that attempt.
- If found, output `tier=quick files=[]` plus `reused_run=<id>`: security
  scans, quality and architecture still run on the queue commit; the full-only
  jobs are skipped and the summary links the reused run.
- Any lookup failure, a different tree, a non-success, a cancelled or partial
  attempt, or a missing reachability job runs the full matrix as today.

Expected saving: one full matrix per single-PR queue entry with an unmoved base
(most entries in a quiet queue), about a third of the CI minutes per packet.

## Safety argument

- **CI is a function of the tree.** Every job checks out a commit and runs
  commands from that commit's workflow, scripts and lockfile; nothing reads the
  commit SHA, message or parents except `ci-selection.mjs` (tier choice) and the
  run title. Same tree means same code, same tests, same pinned images and
  lockfile, so the same verdict up to non-determinism.
- **Non-determinism is not newly accepted.** A flaky test that passed in run 1
  could fail in run 2; MAIN-PUSH-1 already accepts one green full run per SHA as
  the merge evidence, and this keeps exactly that standard (one green full run
  per tree), it does not lower it to a quick tier.
- **The workflow cannot exempt itself.** The tree includes `.github/`, so a
  change to the workflow, the selection script or the reuse script changes the
  tree and can only reuse a run that executed that same changed workflow.
  Promoted runs already refuse a merge tree whose `ci.yml` differs from both
  parents (`ci-selection.mjs`).
- **No stale base.** If main moved, the queue tree differs (it contains the new
  base) and the full matrix runs. Grouped entries likewise differ.
- **Binding.** The reused run must be a `workflow_dispatch` or `merge_group`
  run with `conclusion: success`, matched by tree hash computed from git, not by
  a title alone; the title only narrows the search.
- **Required checks stay required.** Branch protection still sees every
  required job name on the queue commit (skipped full-only jobs report success
  via `check-ci-results.mjs`, as MAIN-PUSH-1 does today); quality, architecture
  and the security scans still execute.

## Not proposed

- Reusing a quick-tier run, a run from a different tree, or a run older than a
  bound the orchestrator may want (an optional age limit, e.g. 72 hours, guards
  against an image digest being withdrawn upstream).
- Skipping the PR wrapper instead: the wrapper is what gives the lane an early
  verdict; the queue run is the one that repeats it.

## Control to add when enabled

One expected-red entry: mutate the tree comparison in the reuse script to
compare SHAs' first parents instead of trees, and require the unit test "a
queue commit whose tree differs from the reused run runs full" to fail.

## Required before enabling (DEV-SPEED-1 review)

- Compare the tree of the reused run's actual `head_sha`, read from the Actions
  API, never its title or a dispatch's `merge_sha` input.
- The reused run must belong to this repository and a trusted event (push,
  merge_group or this repository's own workflow_dispatch), not a fork PR.
- The age limit above is mandatory, not optional.
