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
**Which tests.** `composed-application-verification` test 7 (runs 48485336293, 48544316238, 48037924291; killed at 300 s, its eleventh subtest done) and `composed-application-advancement` test 1 (run 48457982338; its sibling test 2 took 273 s in the same run).
**Where the time went (local, PostgreSQL 16, 4 cores; CI is ~1.8x).** Phase marks: a fresh lineage install is 70 s of test 7's tenant A (tenant B installs again: 53 s); advancement test 1 is install 69 s, two candidate compiles 14 s, approval check 35 s, advancement 33 s. `pg_stat_statements` over one install: 41 s of PostgreSQL time, **28.5 s of it in one statement shape** called 436 times: the ranked-source tie check in `validateSelectionSources` (`module-runtime-interpreter.ts`, the `clash` query), run on every price-row write the install's verification probes make. auto_explain: on just-created tables (no statistics, every estimate one row) the planner nests t2 (62 rows) x r1 (48) x t1 (31) and filters the written record last — ~3k inner probes, 60-300 ms per write. A product write-path cost that grows with the square of the price rows, not a test artefact.
**Fix.** The written record's side runs first, in a `MATERIALIZED` CTE that projects only the columns the pairwise predicates read (no whole-row read, so column grants are unchanged); every predicate is kept, only split between the CTE (own side) and the outer join (pairwise).
**Timings (local).** Install: PostgreSQL 41 s -> 15 s, wall 70 s -> 47 s. Verification test 7: **164 s -> 125 s** (tenant A install 71 -> 48.5 s, tenant B 53 -> 39 s, approval 35.5 -> 31.5 s). Advancement test 1: **157 s -> 127-133 s**. What remains is spread: 733k statements per advancement test, Node idle 30 s of 48 s per install waiting on round trips; no second hotspot (`verifyCompiledRelease` 3.6 s, `canonicalize` 3.2 s).
**Correctness.** `price-lists.test.ts` (`PRICE_ROW_AMBIGUOUS` on a tied ranked row write, and on an imported tie) green.
**Cannot prove.** A CI time is a sample: at ~1.8x the local times sit near 225-240 s against the unchanged 300 s bound, not far below it. The plan is data-dependent; the CTE fixes the order for any data, but the outer join's cost still grows with the matching rows.

## Class B — customization fields browser runner exceeds 600 s
(in progress)

## Gates
- Local: typecheck; `booking-slot-tracked` 2/2 on local PostgreSQL 16.
