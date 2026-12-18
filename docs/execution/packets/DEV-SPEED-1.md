# DEV-SPEED-1 — Installed-database snapshot helper (default off), affected-test selector, tree-reuse proposal

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/DEV-SPEED-1` from `claude/batch-240` at `3071170a5`. Test helpers, two scripts, one dev script, one proposal. No `.github/`, product, permission, grant or migration change.

## Today, missing, slice (file evidence)
- Every PostgreSQL test gets its own container (`test/helpers/postgres.ts`). Migrations cost ~1 s; the real per-test cost is the base-release install (stage, verify, activate: 50-70 s), repeated by every `withStaffBrowser` / `withOrderEntryFixture` call (50 files, 26 + 68 call sites).
- Slice: (1) `scripts/affected-tests.mjs` selector; (2) `test/helpers/postgres-snapshot.ts`, content-addressed snapshot restored into each test's own container; (3) slow-file and setup-cost measurements (first pass, below); (4) `docs/execution/proposals/DEV-SPEED-1-tree-reuse.md`.
- Follow-ups: advance a restored cluster's transaction counter past every stored ID (the only way the snapshot can ever apply, see item 1); actions/cache across jobs; selector refinement by coverage; a compiled-application cache (brief item 2a, not built).

## Review items -> what changed (review of 7b9fca1)
1. Transaction IDs from another cluster -> `transactionIdValues()` enumerates every xid/xid8 column from the catalog (arrays, domains, composites included, nothing hand-listed). `capture()` refuses when any holds a value; restore re-checks and throws. Tests: "an install holding a transaction ID ..." (4 column kinds; null-only is captured; a hand-made snapshot is refused on restore). FINDING: the capture points are NOT empty. The base install of both fixtures holds `record_creation_batches.writer_xid` 1107, `record_creation_occurrences.writer_xid` 1107, `trust_business_change_documents.writer_xid` ~3570 (logged refusals for order-entry and staff-browser). The hazard was real; the helper now refuses both fixtures, so no fixture can be snapshotted today.
2. On/off evidence -> ORCHESTRATOR RULING applied: default OFF everywhere, CI included (`SNAPSHOT_FIXTURES` is empty; `NORTH_STAR_DB_SNAPSHOTS=on` opts in, `=off` out). Condition (a) is met; condition (b) (on/off over every call site) was not run: with (a) every "on" capture is refused, so an "on" run never restores and the comparison would prove nothing. No suite is turned on. Spot check with `=on`: locations 1/1, staff-books-start 2/2, both refused capture. No fixture or test keys a directory or external resource by tenant id (grep for tenantId in path joins, tmpdir, mkdtemp: none).
3. Key without time/environment -> key hashes the UTC date and the value of every environment variable any hashed source reads (`process.env.NAME`, found by scanning the files). Test + control `dev-speed-1-key-without-date`.
4. Input roots -> key hashes every tracked and untracked non-ignored file of any type except `docs/` and `*.test.ts`/`*.spec.ts` (so `apps/web/src/`, `scripts/`, root manifests, `test/fixtures/` and `test/evidence/` are in). Test on a scratch repository + control `dev-speed-1-input-digest-drops-a-root` (the product-input digest control the review asked for).
5. `postgresOptions` not in key -> comment in `snapshotKey` and `order-entry-fixture.ts`.
6. Prune race -> `readSnapshot()` reads both files first; ENOENT is a miss.
7. Sequences -> `fingerprint()` compares `pg_sequences.last_value`.
8. Selector narrower than the truth -> every narrowed answer carries every `test/architecture/` file. Existing expectations gained that file (none dropped); new test + control `dev-speed-1-selector-drops-architecture`. Claim 5 reworded.
9. GitHub Docker `pg_restore` unverified -> moot while off in CI; still unverified.
10. Order-entry old path -> with the default off all 68 call sites take the old `startComposedApplication` install path.
11. fake-docker exec -> limited to pg_isready, psql, pg_dump, pg_dumpall, pg_restore.
12. World-readable /tmp -> default directory is per user (`north-star-db-snapshots-<uid>`), created 0700.
- Controls: both reviewed controls kept (the grant control's test is renamed, see claim 1). Tree-reuse proposal gained the reviewer's three preconditions.

## Claims
1. Restore fidelity: a restored snapshot equals the captured database (roles, memberships, globals, every row, sequence positions, schema up to re-deparsed CHECK/WHEN parentheses) and re-migrating it changes no row. Proven on a migrated database: the full install is refused by claim 2, so the earlier install-level proof cannot run; the install test now asserts the refusal.
2. No restored database carries a transaction ID: capture refuses and restore throws when any xid/xid8-carrying column holds a value.
3. The key changes with every product input, the date, the environment the sources read, the image, the label and caller inputs.
4. Default off: no fixture, CI job or suite restores a snapshot unless listed in `SNAPSHOT_FIXTURES` (empty) or opted in by environment.
5. The selector answers "all" for a deletion, rename, root manifest, lockfile, tsconfig, `.github/` change or any non-Markdown file no test reaches; a narrowed answer always includes every architecture test, but can still miss a non-architecture reader whose path it cannot see, so it is advisory (not wired into CI).

## Measured (first pass, laptop; before the guard)
- With snapshots forced on: payables 457 s -> 122 s (7/7 both), staff-fresh-inflow 596 s -> 494 s (3/3), nine order-entry/staff files 1749 s -> 660 s (41/41). These savings are not available now: the guard refuses both installs.
- Ten slowest files (CI estimates, s): staff-refund-publication 1000, staff-fresh-inflow 975, customer-link-decisions 940, staff-return-refund 900, workflow-condition 759, staff-stock-cycle 720, staff-receipt-payable 720, contract-signatures 700, staff-booked-inflow 675, payables 623.
- Top setup costs: base install and release verification (50-150 s per install); isolated compiler forks (rental discovery 5 compiles 107 s); migrations ~1 s; container start ~0.6 s.
- Selector over 55 recent merges: mean 51,344 s vs 57,204 s; not wired into the quick tier.

## Controls (test/evidence/DEV-SPEED-1.expected-red.json, all 7 red and restored)
- `dev-speed-1-restore-drops-a-grant` -> claim 1; `dev-speed-1-capture-with-transaction-ids`, `dev-speed-1-restore-with-transaction-ids` -> claim 2; `dev-speed-1-stale-snapshot-key`, `dev-speed-1-input-digest-drops-a-root`, `dev-speed-1-key-without-date` -> claim 3; `dev-speed-1-selector-drops-architecture` -> claim 5.

## Gates (lane, final head)
- `tsc --noEmit` clean; eslint and prettier clean on touched files; `test/unit/affected-tests.test.ts` 6/6; `test/postgres/postgres-snapshot.test.ts` 6/6 (97 s; postgres-102 265 + 160 s estimate, under 480); `locations` 1/1 off; `locations` + `staff-books-start` 3/3 on; `expected-red.mjs run` 7/7; `regen-shared.mjs --check` current.
- Not verified: full matrix; GitHub's Docker `pg_restore` path; on/off over all 50 fixture files (see item 2).

## Decisions
- Snapshot instead of `CREATE DATABASE ... TEMPLATE`: one container per test.
- Equivalence proof moved to a migrated database rather than adding a guard bypass.
- No suite enabled: the ruling's condition (a) refuses both fixtures.

## Test it yourself
1. `node scripts/affected-tests.mjs --files test/helpers/staff-fresh-inflow.ts` lists the reached tests plus all architecture tests; `--files package.json` prints ALL.
2. With PostgreSQL (packet LIST-SEARCH-1 setup), run `test/postgres/postgres-snapshot.test.ts`: the install test prints the transaction IDs it holds and shows the refusal.
3. `NORTH_STAR_DB_SNAPSHOTS=on NORTH_STAR_DB_SNAPSHOT_LOG=/tmp/s.log` on any staff test: `/tmp/s.log` shows `refuse` with the counts.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DEV-SPEED-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"94f45dac853c077972c06d1ff128ce1da86a46bf","changedPaths":["docs/execution/packets/DEV-SPEED-1.md","docs/execution/proposals/DEV-SPEED-1-tree-reuse.md","package.json","scripts/affected-tests.d.mts","scripts/affected-tests.mjs","scripts/dev/fake-docker.sh","test/architecture/repository-hygiene.test.ts","test/evidence/DEV-SPEED-1.expected-red.json","test/helpers/order-entry-fixture.ts","test/helpers/postgres-snapshot.ts","test/helpers/reachability-producers.ts","test/helpers/staff-browser-fixture.ts","test/postgres/postgres-snapshot.test.ts","test/unit/affected-tests.test.ts"],"symbols":[{"path":"test/helpers/postgres-snapshot.ts","name":"transactionIdValues"},{"path":"test/helpers/postgres-snapshot.ts","name":"productInputDigest"},{"path":"test/helpers/postgres-snapshot.ts","name":"snapshotsEnabled"},{"path":"test/helpers/postgres-snapshot.ts","name":"installedSnapshot"}]}
```
