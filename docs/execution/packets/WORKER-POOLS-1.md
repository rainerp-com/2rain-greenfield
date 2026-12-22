# WORKER-POOLS-1 — the file scanner and the receipt sealer survive a lost database connection

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Branch `packet/WORKER-POOLS-1` from `packet/BATCH-251L` `12b491d25`. No migration, permission or grant. No Critical path. Stops: none.

## What existed, what was missing
- `apps/api/src/staged-scanner-worker.ts` and `receipt-sealer.ts` built a `pg.Pool` with no error listener, so an ended connection ended the process.
- The other services already use `survivePoolClientErrors` (BATCH-249G).
- Follow-up, listed only: the other one-shot scripts that build a pool were not surveyed.

## Claims
1. Both pools are wrapped in `survivePoolClientErrors`.
2. A scan whose connection ends is answered 503, stores no verdict and is scanned again when asked; it is never answered "clean".
3. The running sealer keeps running after its connection ends while idle, while reading the work list, or while writing a seal.
4. The signature whose seal write was lost is sealed on a later read, exactly once, and its receipt bundle verifies.
5. `--once` and every error that is not a lost connection still stop the sealer.

## One thing beyond "wrap both pools"
The sealer has no caller: its own loop is the caller. A work read that failed would still have ended the process, against the design's "the process lives and the next job works". `start` now raises the alarm `database-connection-lost` and reads again on the next poll (2 s). No write is retried; a lost seal write raises `seal-refused` as before.

## Tests
- `test/postgres/worker-pools.test.ts` (new): the scanner as its deployed process; idle, holding a transaction, and with a query blocked. Shard number provisional.
- `test/postgres/contract-signatures.test.ts`: one subtest; the sealer as its deployed process.
- `test/unit/signature-receipt.test.ts`: one subtest for claim 5.
- `test/helpers/service-process.ts` (new): runs a service and ends its backends.

## Controls (each run red and restored in the sandbox)
- `wp1-scanner-survives-a-lost-connection`
- `wp1-interrupted-scan-is-never-clean`
- `wp1-sealer-survives-a-lost-connection`
- `wp1-sealer-reads-again-after-a-lost-read`
- `wp1-sealer-never-skips-a-lost-write`

## Gates
Node 22.22.2, apt PostgreSQL 16 through `scripts/dev/fake-docker.sh`.
- typecheck, eslint (touched files), prettier, `regen-shared --check`: clean.
- `worker-pools.test.ts` 1/0; `contract-signatures.test.ts` 28/0.
- `signature-receipt`, `zone-data-entries`, `connector-egress-sites`, `repository-hygiene`: 52/1. The one failure, "matrix lock and legacy-process waits", needs `docker ps`, which this machine lacks; it fails the same way on the base `12b491d25`.
- `expected-red` run: 5 of 5 red and restored.

## Not verified
- Full CI and the shard estimate of the new file (90 s written).
- A real database restart: the tests end backends; "cannot connect yet" (refused, starting up, timeout) is matched by code but not exercised.
- A real ClamAV: the tests use a stand-in daemon.

## Test it yourself
1. Run the scanner and the app as usual. Attach a file to a record: it is accepted.
2. Restart PostgreSQL. The scanner process is still running.
3. Attach another file: it is scanned. A file sent while the database was down is refused with "Document scanning is unavailable"; send it again.
4. With `npm run sealer` running, restart PostgreSQL, then sign a document: it reads "sealed" within seconds, and the sealer log shows at most `database-connection-lost` or `seal-refused` lines.

## Decisions
- A lost read is waited out in the sealer's loop (see above); Owner may change: nothing ruled.
- The sealer's half is proved inside `contract-signatures`, which already has signed outcomes to seal.

```record-claim
{"schemaVersion":"northstar.record-claim/v1",
"packet":"WORKER-POOLS-1",
"base":"12b491d256004e9f4fd028b28aaa3503a75188e3",
"head":"d1a76edff19cce2f2d562e649ce21a5eb8cf149f",
"changedPaths":[".github/workflows/ci.yml",
"apps/api/src/receipt-sealer.ts","apps/api/src/staged-scanner-worker.ts","package.json","scripts/run-matrix.sh","test/evidence/WORKER-POOLS-1.expected-red.json","test/helpers/service-process.ts","test/postgres/contract-signatures.test.ts","test/postgres/worker-pools.test.ts","test/unit/signature-receipt.test.ts"],"symbols":[
{"path":"apps/api/src/receipt-sealer.ts","name":"lostConnection"},
{"path":"test/helpers/service-process.ts","name":"startService"},
{"path":"test/helpers/service-process.ts","name":"endBackends"}]}
```
