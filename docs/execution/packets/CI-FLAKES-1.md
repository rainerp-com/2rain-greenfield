# CI-FLAKES-1 — root causes of the three intermittent CI failures that eject PRs from the merge queue

Status: IN PROGRESS
CI tier: full (not yet dispatched)
Behavioral, test infrastructure only · no Critical path · no migration, no rung · no gate weakened (no timeout, budget, retry, skip or assertion changed).

## Class C — `booking-slot-tracked` dies with 57P01 (shard 64, run 48558661314)
**Cause.** `test/agent/agent-world.ts` closed a world with `runtime.close()` then `DROP DATABASE … WITH (FORCE)`. The test's own pool (`new pg.Pool({ connectionString: world.databaseUrl })`, `booking-slot-tracked.test.ts:99,248`, no `'error'` listener) was ended first, but `pg-pool`'s `end()` resolves once it has *called* `client.end()` (`pg-pool/index.js` `_pulseQueue`/`_remove`), not once the backend has gone. On a loaded runner the backend is still alive when FORCE sends it SIGTERM; its `FATAL 57P01 terminating connection due to administrator command` reaches the half-closed client, the pool's idle listener re-emits it on a pool with no listener, and node:test files it as an `uncaughtException` against the running test. Nothing else in the repository terminates backends (no `pg_terminate_backend` outside `module-storage-transition`, a different shard; the container is removed by SIGKILL, which sends no 57P01).
**Evidence.** Deterministic local repro (backend frozen with SIGSTOP to stand in for an unscheduled process, then `pool.end()`, then `DROP … WITH (FORCE)`): `UNCAUGHT: terminating connection due to administrator command`, the exact CI message; with the fix, `clean`. CI timing fits: test 2 failed at its own teardown (TAP line at 14:37:33.74, file end 0.4 s later).
**Fix.** `dropWorldDatabase` (`test/agent/agent-world.ts`): wait until `pg_stat_activity` shows no backend on the world's database (bounded at 10 s, monotonic clock), then drop WITH (FORCE). FORCE stays the last resort, so a connection genuinely leaked open is still terminated and still surfaces.
**Cannot prove.** CI cannot show the race's absence in one run (1 failure in 41 recent full runs of shard 64); the repro proves the mechanism and that the wait closes it. A test that leaks an open connection past `close()` still fails, by design.

## Class A — composed-application tests hit the 300 s per-test timeout
(in progress)

## Class B — customization fields browser runner exceeds 600 s
(in progress)

## Gates
- Local: typecheck; `booking-slot-tracked` 2/2 on local PostgreSQL 16.
