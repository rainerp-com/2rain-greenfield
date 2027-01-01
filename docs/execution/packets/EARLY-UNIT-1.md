# EARLY-UNIT-1 — check a join before opening its pull request

Status: CODE FINAL
CI tier: pull request

Branch `packet/EARLY-UNIT-1` from 45abf4389d36b00c798274dbeeb3c1f8b90a7043.
Critical review applies to the workflow. Rule zero has no product blocks here.

**For the owner.** The team can see which tests fail together before opening a
pull request. One manual request runs 21 checks in parallel on the same commit.
Failures in one job leave the others running. The pull request still gets its
normal checks.

## What changed

- `evidence.yml` adds an optional `join` mode for a manual run. It resolves
  the target once. Every job checks out that SHA without keeping credentials.
  The existing read-only permissions, other modes and defaults stay in place.
- The fixed list runs eleven unit parts, compile timing, upgrade replays,
  walkthroughs, both architecture suites, compiler, integration, agent,
  contracts and preflight. It accepts no command or suite name from the caller.
- Each runner uses the pinned tools, frozen install and a clean checkout with
  the earlier commits needed by replays. Test jobs build where CI does.
  Integration uses CI's code room and picture reader. Preflight checks types
  and emits declarations in separate steps to keep memory use down.

## Evidence

`test/architecture/evidence-on-demand.test.ts` checks the manual selection,
the fixed list against package scripts, the shared SHA, read-only permissions,
setup and clean tree checks. All 11 tests passed locally. A hosted run is
still needed to verify execution and timing on GitHub.

## Test it yourself

From a pushed commit in a checkout of the proposed join, run

```bash
gh workflow run evidence.yml --ref packet/EARLY-UNIT-1 -f mode=join -f ref="$(git rev-parse HEAD)"
```

Check that every suite names the target SHA, every job finishes successfully
and the control, snapshot and named file jobs stay skipped.
