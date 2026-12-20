# PUBLISH-SPEED-3-CLEANUP — Release verification cleans up in dependency order on three workers

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base: `96c50b349` (`packet/PUBLISH-SPEED-2-DESIGN`). No migration. No permission or grant. Critical: `release-verification-service.ts` (scheduler call and A2 indexes); CI: shard 140 added to `ci.yml`.

## Start: exists, missing, slice

- Exists: `archiveProbeRecords` (`release-verification-service.ts:1898` at base) archived ~3,100 probe records one at a time, newest first: 52.6-61.7 s per verification here.
- Missing: any order other than serial. Linear catalog scans on every operation (`#operations.find`, `#findQueryForEntity`, fixture search).
- Slice (design option A1 + A2): new `verification-cleanup-order.ts` builds the entity graph from compiled storage relations (edge source to target), collapses strongly connected and guard-coupled sets into one group (Tarjan), and runs ready groups on at most 3 workers, newest first inside a group. The per-record step (`#archiveProbeRecord`) is the old loop body unchanged: readability get, fixture clear, audited archive. A2: maps by operation id, by (entity, effect kind), by query id, by (entity, query type) for plain queries, and by record for fixtures, each keeping the first match in catalog order.
- Left: option B (concurrent scenarios), C (larger reviewed sets): separate packets per the design.

## Archive-time guards: each follows a declared relation or reads nothing an archive changes

| Guard | Where | Order-safe because |
|---|---|---|
| live dependents | `module-runtime-interpreter.ts:8331` (call 8294) | reads sources of `restrict` relations: declared edge, child first |
| parent guard / live parent | `:7633`, `:7758` (call 7151) | `parentScopedChild` relation: declared edge, child first |
| progress source parent live (floor) | `:7022` | source line to header relation: declared edge, line first |
| progress floor | `0149:255-302` | reads immutable allocations; no archive writes them |
| nothing waiting (line stock) | `line-stock-guard.ts:277` | line to host declared; slip state read ignores `archived_at` |
| bookings, class members | `0088:1365` (call `:5742`); lock `:2849` | booking rows; only booking commands write them |
| selection overlap, uniques | `:4150`; materializer unique predicates | live rows only: an archive can only lift them |
| funded receipt trigger | `0117:747` | the record's own funding row |
| **open-invoice lock** | `docgen-invoiced-guard.ts:127` (live check `:113-117`) | **no declared relation** (invoice line names the billed line only in `open_item_supplied_lines`): billed-line entity, invoice entity and every entity with a relation to the invoice are coupled into ONE serial group (`archiveGuardCouplings`); unreadable generations couple every entity |

## Measured (sandbox, 4 cores, PostgreSQL 16, Node 22.23.5; `combined-business-publish-13`, change 14, two verifications per run)

| | Run 1 install / approval | Run 2 install / approval | Publish change 14 |
|---|---|---|---|
| Before (base) cleanup | 52.6 / 61.2 s | 61.7 / 59.4 s | 149.6 / 156.1 s |
| After cleanup | 22.2 / 21.0 s | 20.4 / 21.4 s | 113.3 / 112.9 s |

About 2.8x on the cleanup (~38 s saved per verification), -26% per publish at change 14. Scenario time unchanged (70-76 s both). Timers were a throwaway patch, not committed. Base run 1's approval number may overlap the start of the next run by a few seconds.

## Proof on PostgreSQL (`test/postgres/verification-cleanup-order.test.ts`, shard 140, 210 s here)

One database, one layout-only change drafted twice (two candidates, one plan). One approval runs the serial cleanup (one group, newest first), the other the scheduled one. Both: no record written by an audited operation keeps a non-archive last change document; per table the same archived rows (1,725), per archive operation the same change documents and receipts; live rows no audited write touched (15 per-company rows, record id = company id, left alike by both) match; the scheduled candidate activates. The order test (chain, diamond, self-reference, cycle; deterministic at one worker; 25 randomised three-worker runs; serial plan = newest first) is in `test/unit/verification-cleanup-order.test.ts`.

## Gates (in lane)

- `tsc --noEmit` (5120 MB): 0 errors. Prettier and ESLint on the 11 touched files: clean. `regen-shared --check`: current. `expected-red validate`: 4167 entries OK.
- PostgreSQL: `verification-cleanup-order` 1/1 (final form; 10 runs while building it). `combined-business-publish-13` 1/1 four times (base ×2, this branch ×2), the measurement runs above.
- Unit: `verification-cleanup-order` 7/7. Architecture: `repository-hygiene` 12/13 and `test-lock-observability` 18/20; the same tests fail identically on the base (sandbox runs as root without docker).

## Controls (`test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json`)

All five red and restored (`expected-red.mjs run`): `publish-speed-3-parent-before-child` (edges reversed: the archive guard refuses, "record has active dependent records", and verification refuses the release); `publish-speed-3-drop-one-record` (the oldest record is never handed out: "a live probe row remained after verification"; dropping the newest instead fails closed on its parent's archive); `publish-speed-3-settle-before-throw` (reject while archives are in flight: "the error surfaced before the archives in flight settled"). Re-pointed and re-run: SALES-PARITY `verification-reads-records-through-a-plain-get`, `verification-refuses-unreadable-probe-records`.

## Not verified

- Full CI and hosted runners (none dispatched). Shard 140's 420 s estimate is the local 210 s doubled.
- Node 22.22.2 pin: runs used 22.23.5 (no digest depends on it).
- No combined-business change publishes with a docgen `bill` lock, so the open-invoice coupling is proved only in the unit test.

## Test it yourself

1. Install PostgreSQL as in the lane brief. Run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/verification-cleanup-order.test.ts`: one pass; the log shows `serial approval ms` against `scheduled approval ms` (about 66-72 s against 46-52 s here).
2. Run `node --import tsx --test test/unit/verification-cleanup-order.test.ts`: 7 pass; the one-worker order is printed in the test as the expected list.
3. Publish any change in Customize: approval is about 20 s shorter on a large application, and every probe record is still archived (no new live rows).

## Decisions

1. The scheduler lives in a new non-Critical file so the order can be unit-tested; the Critical file only calls it. `serialVerificationCleanup` (AsyncLocalStorage) can only lower the width to the old serial order; tests use it.
2. Open-invoice lock: coupled conservatively instead of proving order-independence.
3. The PostgreSQL proof compares archive audit rows only: a base scenario rewrites one price list entry 20-99 times before any cleanup starts, varying run to run in serial mode too (pre-existing; filed below).
4. Shard 140 added by hand (`package.json`, `run-matrix.sh`, `ci.yml`, producers, lock-observability pin), as fd2b76192 did; the two-run test does not fit any shard's 480 s budget.
5. Two SALES-PARITY controls re-pointed at the moved text (same mutation in meaning).

Filed: the price-list-entry repeat-update scenario (non-deterministic count) and the 15 per-company rows verification leaves live, both pre-existing.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-SPEED-3-CLEANUP","base":"96c50b3493b83c7b6659a1919f71809100673508","head":"7962ab162d7ca0bed04f534e1b30e17cd6f3ed40","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/verification-cleanup-order.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json","test/evidence/SALES-PARITY.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/verification-cleanup-order.test.ts","test/unit/verification-cleanup-order.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"archiveInDependencyOrder"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"cleanupPlan"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"archiveGuardCouplings"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"serialVerificationCleanup"}]}
```
