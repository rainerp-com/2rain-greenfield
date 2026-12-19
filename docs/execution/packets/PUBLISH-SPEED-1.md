# PUBLISH-SPEED-1 — Publishing a change to a large application: where the time goes, and the safe part of the fix

Status: STOP (the 2x publish and 1.5x setup targets need release verification to run its scenarios concurrently or arrange less, which changes how a Critical check runs; the safe speed-ups below are built and gated green and can merge alone)
Base: `b8c587ad3` (`origin/claude/fix-245`). No migration. No permission or grant. Critical paths: none edited (verifier and activation untouched; the envelope and interpreter plumbing they call is).

## Measured first (sandbox: 4 cores, local PostgreSQL 16, Node 22.22.2)

Shard 13 (71-type application, publishes change 14): setup 111 s = compose 13, release 2, app 95, customize 0.3; publish 92 s = draft 6, approve 74, activate 2.
- **Release verification is ~80% of both.** It runs once at install (app phase, 75 s) and once at approval (67 s). The plan has 1,193 scenarios at change 14 (666 at change 0, 1,226 at 15), so the cost grows with the record types.
- Per verification: scenarios 36-40 s (declared evidence 15 s, searchable exclusion 12 s, archive restrict 6 s); probe cleanup (`archiveProbeRecords`, `release-verification-service.ts:1898`) 31-34 s; staging and registering 4 s.
- About 556,000 statement messages (274,000 round trips, ~6,900 semantic operations, ~40 round trips each), all serial on one connection. Per round trip: ~143 µs PostgreSQL, ~108 µs Node, ~63 µs latency. Node is idle 55 s of the 85 s activation window.
- Top statement costs per verification:
  - module `INSERT` 6.3 s (1.8 ms median, spent in index maintenance inside the insert; triggers take 0.05 ms);
  - trust evidence inserts 12 s (five per operation, `postgres-trust-service.ts`);
  - per-relation dependents `SELECT 1 ... LIMIT 1` ×23,600 (`module-runtime-interpreter.ts:8318`, one per restricting relation per archive);
  - role reads around `SET LOCAL ROLE` and `RESET ROLE` ×40,000 (`module-runtime-interpreter.ts:15186`);
  - `RESET ROLE` and `RESET ALL` sent separately ×23,000 (`request-context.ts:1043`).
- Node work that rescans the whole catalog on every write: `datedBindings`, `lineStockBindings` (via `requireNothingWaiting`) and `parentGuardsFromCatalog`, about 2 s together.
- Compose (13 s) is test-helper time; repeated compiles: none found.

## What changed (results identical; every check still runs, in the same order)

1. `withModuleRuntimeRole`: each role statement and the role read it is checked by go in one simple query (`SET LOCAL ROLE ...; SELECT ...`). The read after the reset works the same way. That is two fewer round trips per module operation.
2. `releaseConnection`: `RESET ROLE; RESET ALL` in one query. A failure still destroys the connection.
3. `assertNoActiveDependents`: one statement with one `EXISTS` per restricting relation, in declaration order. It still refuses with the first relation that has a live dependent, by name. A missing source entity is still raised after the relations before it. A column that is not a uuid keeps the old one-query-per-relation path.
4. `datedBindings`, `parentGuardsFromCatalog` and the line-stock guard's bindings are memoised per frozen catalog object (WeakMap). Unfrozen input is computed every time, as before.

## Before / after (medians of clean runs; sandbox, single runs vary ±15%)

| Stage | Shard 13 before | after | Shard 1 before | after |
|---|---|---|---|---|
| setup total | 111.4 s | 109.1 s | 85.8 s | 84.9 s (noise) |
| setup app (install + verify + seed) | 95.2 | 91.9 | 70.0 | 69.5 |
| publish one change | 91.6 | 85.3 (-7%) | 48.1 | ~45 (-6%) |
| approve + activate inside publish | 85.4 | 78.4 | 44.1 | ~40 |

Samples: shard 13 publish before 91.6 / 92.7 / 91.0, after 81.6 / 106.8 / 85.3. Shard 1 before has one clean run; the worktree runs loaded changed packages and were discarded.

## Left, and why

- **Concurrent scenarios or cleanup (the only 2x lever).** Not done: searchable-exclusion probes read every live record of an entity, the executor shares unsynchronised caches (`#sharedArrangements`, `#observedFixtures`, `#createdRecords`), and the candidate view carries request-scoped read-snapshot state. Concurrency would change what probes observe. That is an orchestrator design decision for the verifier (Critical).
- Arranging less (shared parents) or skipping the cleanup get: that is less checking, so it is refused by the brief.
- Insert cost (indexes) and trust inserts (five per operation): changing them means changing storage DDL or trust evidence, so pins and audit rows would move.
- Carrying verification forward between releases: forbidden (no skipping or caching of verification).
- Estimated effect on CI shards 124-131: about 5-10% of each verification, roughly 10-30 s per shard. Shard 131 (372 s on its passing CI run, 470 s limit) would land near 340-350 s. **The timeout risk on slow runners remains.**

## Gates (in lane)

- `tsc --noEmit` (5120 MB): 0. ESLint and Prettier on the 6 touched files: clean. `regen-shared --check`: current. `expected-red validate`: 4164 entries OK.
- PostgreSQL: `combined-business-publish-13` 1/1 (×3), `-1` 1/1 (×2), `publish-speed-envelope` 1/1 (new), `catalog-extras` 1/1, `read-snapshot` 3/3, `tenant-isolation` 2/2, `party-runtime` 2/2, `module-runtime` 27/27, `multi-line-tables` 1/1, `progress-quantity` 21/21, `line-fill-member` 1/1, `record-import` 2/2, `line-stock` 14/14, `resource-allocation` 16/16. `release-activation` 13/15: its clock-step subtest calls `docker pause`, which the sandbox's fake-docker lacks.
- Unit: `request-work-meter` 3/3; line-stock, purchasing and linked-step 96/96.
- Preflight: 14/16. The records step needs a commit missing from this shallow clone; lock-observability fails under root, as on earlier bases.
- Full CI not run; it rides the orchestrator batch.

## Controls (`test/evidence/PUBLISH-SPEED-1.expected-red.json`, 4/4 red and restored)

`publish-speed-module-role-switch`, `publish-speed-module-role-reset`, `publish-speed-connection-reset` (all three killed in `publish-speed-envelope`), and `publish-speed-archive-restrict-one-statement` (release verification's archive-restriction probe refuses the release).

## Test it yourself

1. Install PostgreSQL as in the lane brief, then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/combined-business-publish-13.test.ts`.
2. Expect one pass. The log lines `combined-publish-13 setup` and `batch` show the stages; compare them with the table above.
3. `node --import tsx --test test/postgres/publish-speed-envelope.test.ts`: on one reused connection, module writes run as the module role, and a session setting does not reach the next borrower.

## Decisions

1. Status STOP, not BUILT: the targets cannot be met without changing how verification executes. The built part is safe to merge on its own.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-SPEED-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"d832e4943912e2863c41991b9ad0a22b8b626728","changedPaths":["packages/postgres-provider/src/line-stock-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/request-context.ts","packages/runtime/src/semantic-operation-gateway.ts","test/evidence/PUBLISH-SPEED-1.expected-red.json","test/postgres/publish-speed-envelope.test.ts"],"symbols":[]}
```
