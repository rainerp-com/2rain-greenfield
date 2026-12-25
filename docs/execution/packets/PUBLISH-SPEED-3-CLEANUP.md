# PUBLISH-SPEED-3-CLEANUP — Release verification cleans up in dependency order on three workers

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50611346376
Base: `816ec676e` (`claude/batch-246b`, merged in; first round on `96c50b349`). No migration. No permission or grant. Critical: `release-verification-service.ts`; `request-context.ts` (one observing line). CI: shard 153 (next free after batch 246's 140-152).

## Start: exists, missing, slice

- Exists: `archiveProbeRecords` archived every probe record one at a time, newest first (52.6-61.7 s per verification at change 14 of the combined business).
- Slice (design A1 + A2): `verification-cleanup-order.ts` builds the entity graph from compiled storage relations plus declared couplings, collapses strongly connected sets (Tarjan), runs ready groups on at most 3 workers, newest first inside a group. The per-record step is the old loop body. A2: catalog and fixture lookups indexed, first match kept.
- Left: design options B and C (separate packets).

## Review of 6661a99e4 -> what changed

- H1 (evidence replay on retry): `#executeForPersist` returns the persist step; it runs only after `runThenCleanup` returned, so a failed cleanup writes no evidence. Before any scenario, `#refuseLiveProbeRecords` finds records first written under this release id whose last change document is not their archive and refuses by name (`VERIFICATION_PROBE_RECORDS_LEFT_LIVE`). PostgreSQL: a cleanup failing after 5 archives leaves the release unapproved and no evidence; the second approval is refused by name. Controls: `evidence-after-cleanup`, `left-live-refused`.
- H2 (fixture clear reads the unit across no relation): `verificationCleanupOrder` couples every quantity entry's subject, unit, conversion and owner (from the definition and from each coupled-record witness), all entries as one group; a fixture on an entity no entry names, a hold with no resolvable reservation entity, or unreadable totalled relations make the release serial. Statement table (every statement the cleanup runs, not only archive guards): header of `verification-cleanup-order.ts`. PostgreSQL: the measured-entry release (2 fixture clears, 41 groups, 3 workers) leaves no live probe row. Controls: `quantity-entry-coupled`, `unproven-goes-serial`.
- Batch 246 stock holds: host, line and reservation entity of every holding binding are one group. Control `stock-hold-coupled`. Totals refresh: line before header by relation (header archived later).
- M1 (silent deadlock retry): claim corrected (header comment and here): a 40P01 victim's whole transaction is retried once by `withIdempotentTransaction`, same idempotency key; a second deadlock fails the cleanup. `deadlockRetryNotice` tells the cleanup, which logs `VERIFICATION_CLEANUP_DEADLOCK_RETRY` and counts it in its report. Control `deadlock-retry-logged`.
- M2 (pool): `cleanupWorkers` sizes workers from the pool's free connections: one left free, one more kept for the fixture clear's second connection (one group at a time runs it), 1-3. `watchConnectionWaits` ends a wait with `VERIFICATION_CLEANUP_CONNECTION_WAIT` after 10 s of waiters with no connection handed out (there was no bound; none raised). Controls `workers-from-pool`, `connection-wait-named`.
- M3 (totalled headers): line entities sharing a header with a line that locks two headers are one group (`totalledCouplings`, from operations' `totalledRelations`). Control `totalled-lines-coupled`.
- M4: the PostgreSQL proof asserts the serial arm ran serially (report: serial reason, 1 group, 1 worker, at most 1 in flight). Production checks archived = created twice (scheduler: `cleanup archived N of the M records verification created`; service: `VERIFICATION_CLEANUP_INCOMPLETE`). The fixture-clear release is in the proof (ruling 5). Control `serial-arm-is-serial`; `drop-one-record` now killed by the count check.
- M5 (probe company): every company-owned entity has an edge to the legal-entity master, so the company is archived after its records. Control `company-last`.
- L0: shard 153 added by hand as 6b81ebfd did (shard lists are not regenerated). L1: archive idempotency keys depend on scheduling (`#token` ordinal); still unique, bound into no digest. L2: the `\u017f` rewrite in SALES-PARITY reverted. L3: final runs on Node 22.22.2 (below).

## Proof and measurement

- PostgreSQL `verification-cleanup-order` (shard 153): test 1 (distributor, two candidates, serial vs scheduled, then H1) and test 2 (measured-entry fixture release): 2/2, 240 s here; estimate kept at 420 s. Scheduled report on distributor: 40 groups, 3 workers, 1565 created = 1565 archived, max 3 in flight, 0 deadlock retries.
- Measured in the first round (before these fixes; not re-measured at change 14): cleanup 52.6-61.7 s -> 20.4-22.2 s per verification; publish of change 14 149.6-156.1 s -> 112.9-113.3 s.

## Gates (in lane, merged tree)

- Node 22.22.2 (repo pin) for every final run. `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on touched files: clean. `regen-shared --check`: current. `expected-red validate`: 4349 entries OK.
- Unit `verification-cleanup-order`: 15/15. PostgreSQL `verification-cleanup-order`: 2/2 (273 s; serial approval 45.7 s, scheduled 36.0 s, both including scenarios). Architecture `ci-tiers` 16/16; `repository-hygiene` 12/13 and `test-lock-observability` 18/20 fail the same tests on `816ec676e` (sandbox runs as root, no docker).
- Controls, all red and restored on the merged tree (16): this packet's 14 (unit: `settle-before-throw`, `quantity-entry-coupled`, `unproven-goes-serial`, `stock-hold-coupled`, `totalled-lines-coupled`, `company-last`, `workers-from-pool`, `connection-wait-named`, `deadlock-retry-logged`; PostgreSQL: `parent-before-child`, `drop-one-record`, `evidence-after-cleanup`, `left-live-refused`, `serial-arm-is-serial`) and SALES-PARITY's two re-pointed anchors, whose kill messages changed on batch 246 (same claims): `verification-reads-records-through-a-plain-get` (a company-scoped read model is reached first) and `verification-refuses-unreadable-probe-records` (batch 246's revision read refuses first; the mutation removes the cleanup's names).

## Not verified

- Full CI, hosted runner time for shard 153 (none dispatched).
- Leftover probe rows of an abandoned candidate are reported only when that same release is approved again; a new draft (new release id) does not look for them (follow-up). The leftover query scans change documents by release id (no index; pre-tenant).
- No combined-business change has a docgen `bill` lock or a stock hold: those couplings are proved in unit tests only.
- On the proof's application the leftovers of a failed cleanup also make a scenario fail without the by-name check, so the control kills the by-name refusal, not an admission.

## Test it yourself

1. Install PostgreSQL as in the lane brief; run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/verification-cleanup-order.test.ts`: 2 pass; the log prints each cleanup report.
2. `node --import tsx --test test/unit/verification-cleanup-order.test.ts`: 15 pass.
3. In Customize, publish any change: approval is shorter on a large application; if a cleanup ever fails, approving again says which probe records were left live instead of approving.

Filed (pre-existing): price-list-entry repeat-update count; 15 per-company rows verification leaves live; global lock order in `lockTotalledParents`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-SPEED-3-CLEANUP","base":"816ec676eebd194f470cd4b0372547e82ef1ed76","head":"f8fbecd508ea49d5ea75c68638bca01d09d9d914","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/verification-cleanup-order.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json","test/evidence/SALES-PARITY.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/verification-cleanup-order.test.ts","test/unit/verification-cleanup-order.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"archiveInDependencyOrder"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"cleanupPlan"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"archiveGuardCouplings"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"serialVerificationCleanup"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"verificationCleanupOrder"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"quantityEntryCouplings"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"stockHoldCouplings"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"totalledCouplings"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"companyEdges"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"cleanupWorkers"},{"path":"packages/postgres-provider/src/verification-cleanup-order.ts","name":"watchConnectionWaits"},{"path":"packages/postgres-provider/src/request-context.ts","name":"deadlockRetryNotice"}]}
```
