# PUBLISH-SPEED-1 — Publishing a change to a large application: where the time goes, and the safe part of the fix

Status: BUILT (safe part only; review fixes done; full CI rides the orchestrator batch)
Base: `b8c587ad3` (`origin/claude/fix-245`). No migration. No permission or grant. Critical paths: none edited (verifier and activation untouched; the envelope and interpreter plumbing they call is).

**The 2x publish and 1.5x setup goal was not met and moved to PUBLISH-SPEED-2-DESIGN.** The built part saves about 6-7% of a publish. The only 2x lever is running release verification's scenarios (or its cleanup) concurrently; the review lists what a design must keep (snapshots, committed-row visibility, executor state, evidence and cleanup order, lock order, worker count, failure).

## What is measured (sandbox: 4 cores, local PostgreSQL 16)

- Release verification is ~80% of setup and of a publish (shard 13: setup 111 s, publish 92 s, of which approve 74 s). Per verification: scenarios 36-40 s, probe cleanup 31-34 s, ~274,000 round trips, all serial on one connection.
- Hot statements: per-relation dependents `SELECT 1` ×23,600; role reads around `SET LOCAL ROLE`/`RESET ROLE` ×40,000; separate `RESET ROLE` and `RESET ALL` ×23,000; three whole-catalog rescans per write (~2 s).

## What changed (results identical; every check still runs, in the same order)

1. `withModuleRuntimeRole`: each role statement and the role read that checks it go in one simple query. `releaseConnection`: `RESET ROLE; RESET ALL` in one query; a failure still destroys the connection.
2. `assertNoActiveDependents`: one statement, one `EXISTS` per restricting relation in declaration order; the first live relation is still refused by name; any answer that is not exactly `false` per relation refuses.
3. `datedBindings`, `parentGuardsFromCatalog` and the line-stock bindings are memoised per frozen catalog object; unfrozen input is computed every time.
4. Review fix M1: the request work meter (`request-work-meter.ts`) counts a merged envelope query as the statements the server runs (only a leading `RESET ROLE` or `SET LOCAL ROLE north_star_module_runtime` is split off). No `PAGE_BUDGETS` ceiling changed.

Before / after (publish one change): shard 13 91.6 s → 85.3 s; shard 1 48.1 s → ~45 s (single sandbox runs vary ±15%).

## Page budget statements, measured (`test/performance/page-budget.test.ts`, each run in the main checkout at that commit)

| page | base `b8c587ad3` | review head `2ed329b85` (unfixed) | this head | ceiling |
|---|---|---|---|---|
| home | 41 | 39 | 41 | 43 |
| purchase order list | 33 | 32 | 33 | 35 |
| purchase order detail (and tour on) | 35 | 34 | 35 | 38 |
| new purchase order | 23 | 22 | 23 | 23 |
| stock by item | 27 | 26 | 27 | 28 |
| sales order detail | 55 | 54 | 55 | 56 |
| task: open / review | 43 / 43 | 42 / 42 | 43 / 43 | 46 |
| task: confirm | 299 | 270 | 299 | 302 |

Every other column (transactions, authorization, repeats, parses) is identical in all three runs. The unfixed head under-counted by 1-29 statements; this head reads exactly what the base read.

## Review findings

- M1 fixed (above), with control `publish-speed-meter-counts-merged-statements`. `envelope()` in `test/unit/request-work-meter.test.ts` now sends what `request-context.ts` sends.
- L1 recorded, not changed: if relation A has a live dependent and relation B's source table is broken, the archive now fails with B's raw PostgreSQL error instead of `MODULE_ARCHIVE_RESTRICTED` naming A. The archive is refused either way. Restoring the name needs a savepoint around the statement (two more round trips per archive), which undoes the saving; not simple.
- L2 (one snapshot instead of one per relation): unchanged, same parent row lock first.
- L3 fixed: the envelope test sets a session-level `SET ROLE north_star_module_runtime` before the transaction ends; control `publish-speed-connection-reset-role` (cleanup reduced to `RESET ALL`) goes red.
- L4 fixed: `test/unit/publish-speed-memos.test.ts` — two frozen catalogs give two answers, the same frozen catalog the same object, an unfrozen one mutated in place is read again. Controls `publish-speed-parent-guards-memo-frozen-only` and `publish-speed-line-stock-memo-frozen-only`. `datedBindings` and `frozenLineStockBindings` are now exported for this test.
- L5: the per-relation fallback stays (single restricting relation, or a non-uuid column).

## Gates (in lane, Node 22.23.5; no digest test touched)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on touched files: clean. `regen-shared --check`: current.
- PostgreSQL: `publish-speed-envelope` 1/1; `page-budget` 1/1 at base, review head and this head.
- Unit: `request-work-meter` 4/4, `publish-speed-memos` 1/1. Full `test:unit`: compile-perf 5/5; core 2426/2427, the one red (`record-import-task`, expected-red "tree not frozen") was this record being uncommitted during the run, and passes on the committed tree. Architecture suite 372/378: the 6 failures are sandbox limits (fake docker has no `docker ps`; the "unwritable lease" tests run as root, which can write it), all in matrix/test-lock tests this packet does not touch.
- Expected-red: 8/8 entries red and restored (`publish-speed-archive-restrict-one-statement` via `catalog-extras`, the rest via the envelope, meter and memo tests). Earlier round: `module-runtime` 27/27, `catalog-extras` 1/1, `combined-business-publish-13` and `-1`, `line-stock` 14/14 and others, unchanged code since.
- `test:unit:walkthroughs` 477/477. `release-activation` 13/15: the red is the clock-step subtest and its parent, `fake-docker: unsupported: pause` (confirmed in this round's log).
- Not run here: full CI, preflight's records step (shallow clone).

## Test it yourself

1. Install PostgreSQL as in the lane brief.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/performance/page-budget.test.ts`: one pass; the printed statements match the "this head" column.
3. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/publish-speed-envelope.test.ts`: module writes run as the module role, and neither a session setting nor a session role reaches the next borrower.

## Decisions

1. M1 fixed in the meter, not by re-pinning ceilings, so every budget stays comparable with earlier measurements.
2. L1 recorded instead of fixed (a savepoint would cost the round trips this packet removes).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-SPEED-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"a9d572b05292ac4f05e310e1cb1edeb2acb80743","changedPaths":["package.json","packages/postgres-provider/src/line-stock-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/request-work-meter.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/PUBLISH-SPEED-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/publish-speed-envelope.test.ts","test/unit/publish-speed-memos.test.ts","test/unit/request-work-meter.test.ts"],"symbols":[]}
```
