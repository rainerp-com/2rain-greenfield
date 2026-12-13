# BUILDER-PLAN-RUNNER-1 — Run signed-in planning on its own PostgreSQL shard

Status: Merged in [PR #293](https://github.com/rainerp-com/2rain-greenfield/pull/293) at `a58286dd2`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49162875132).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49155630213

## Claims

The signed-in planning file runs on PostgreSQL shard 88. Every existing commercial test stays in its prior suite. All deadlines and executed-file checks remain in force.

## Decisions

Move the complete file. Its [first commercial run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49151974901/job/151200854906) passed the new test in 319 seconds, then exhausted its 30 minutes on subsequent work. The [expanded test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49154256180) took 329 seconds. Its estimate of 400 seconds fits the 480-second shard budget. No existing general shard had that much room.

## Slices

Register the suite producer and include its invocation in both local entry points, the shell matrix and the hosted PostgreSQL matrix. This run includes the two approved stock planning changes and the independent header link.

## Controls

The reachability, test-lock and CI tier tests passed all 57 checks locally. Hosted reachability must still observe the completed file from a successful shard. No test body, timeout or required check changed.

## Gates

Astra accepted `d8c3e87d0`. The full matrix covers the integrated planning and header candidates.

## Test it yourself

Run `corepack pnpm test:postgres:88`.

## Filed

This affects scheduling only. The queue still has to run its own checks.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PLAN-RUNNER-1","base":"2cec73ab1559203a1c1bb24a00a461952152dde3","head":"d8c3e87d03435fdf395faf6eab78332c797e0b30","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/helpers/reachability-producers.ts","test/postgres/staff-stock-planning.test.ts"],"symbols":[]}
```
