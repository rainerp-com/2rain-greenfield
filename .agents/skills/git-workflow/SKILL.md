---
name: git-workflow
description: Branches, commits, landing through the merge queue, worktrees, the
  shared stash and the pre-tenant re-baseline. Read before merging or cleaning up.
---

# Git workflow

## Branch and commit

- One branch per vertical, `packet/<ID>`, cut from current `main` in its own
  worktree. The orchestrator may name another base when finished work is still
  waiting to land.
- Conventional commits, with a `Packet: <ID>` trailer. Stage by explicit path.
- Merge `main` in; do not rebase or amend anything already pushed or reviewed, and
  never force-push a shared branch.

## Landing

1. Merge `origin/main` and regenerate shared files (`AGENTS.md` §5).
2. Commit the record, push, and open the pull request early: its own CI run is the
   one that counts, and a separate full run beforehand does not.
3. When CI is green and any owed review has accepted that SHA, the owner merges or
   has the orchestrator queue it. The queue makes a two-parent merge with the
   packet tip second; `scripts/check-review-record.sh` relies on that.
4. If the queue ejects it, merge `main` again and re-queue. For an infrastructure
   failure re-run the whole workflow, never only the failed jobs: evidence from
   different attempts does not combine.

A conflict in a **derived artifact** (compiled release, coverage decisions,
lockfile, schema snapshot) is regenerated from the merged inputs, never picked.

## Worktrees and the stash

- **The stash is shared by every worktree.** If you must use it:
  `git stash push -u -m "<tag>"`, note its SHA from
  `git stash list --format='%H %gs'`, `git stash apply <sha>`, then drop that entry.
- Before `reset --hard`, `checkout -- <path>`, `clean` or deleting a branch or
  worktree, run `git status` there and commit anything worth keeping.
- Remove your worktree once its branch has landed.

## Pre-tenant re-baseline (ADR-0066)

When the planner refuses a first-party transition, or the lineage grows costly:

1. `corepack pnpm --filter @north-star/web build:app-release -- --pre-tenant-rebaseline`
   (writes a one-entry v1 lineage and ignores the old `app.compiled/`).
2. `corepack pnpm check:app-release` and `corepack pnpm check:demo-release`.
3. `corepack pnpm --filter @north-star/api dev:reset` for your dev database.
4. Always regenerate
   `test/postgres/fresh-tenant-full-replay-schema.snapshot.json`, and commit it if
   it differs.
5. Commit with the change that needed it, body `Re-baseline: <reason>`;
   `check:release-lineage` refuses a dropped release without it.

Claims about history run on synthetic lineages; read the head with
`parseCompiledApplication` or `applications ?? [application]`. No transition from
the predecessor exists after a refused one, so an older-reader proof reads the
predecessor file from git into one database and installs the new head fresh in
another (REBASE-1).
