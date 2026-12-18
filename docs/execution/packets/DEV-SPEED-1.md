# DEV-SPEED-1 — Restore the installed test database instead of reinstalling it; affected-test selector; tree-reuse proposal

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/DEV-SPEED-1` from `claude/batch-240` at `3071170a5`. Test helpers, two scripts, one dev script, one proposal. No `.github/`, product, permission, grant or migration change.

## Today, missing, slice (file evidence)
- Today: every PostgreSQL test gets its own container (`test/helpers/postgres.ts`); 290 files, ~52,500 s of CI estimates. Quick tier selects from a hand-audited map; any `helpers?`, `fixtures?` or unlisted source goes full (`.github/scripts/ci-selection.mjs`). MAIN-PUSH-1 already skips a main push whose exact SHA passed full.
- Measured (laptop, `scripts/dev/fake-docker.sh`): migrations ~1 s per database, so a migrated template saves ~1 s. The real per-test setup is the base-release install (stage, verify, activate): 50-70 s, repeated by every staff-browser and order-entry test (26 + 68 call sites, the slowest files). Release verification rehearses thousands of operations per activation (1.35 M statements in one staff test).
- Slice: (1) `scripts/affected-tests.mjs`, import graph + string-literal data dependencies, answers "all" when it cannot prove less; (2) `test/helpers/postgres-snapshot.ts`, a content-addressed snapshot of the installed database restored into each test's own container, used by `withStaffBrowser` and `withOrderEntryFixture`; (3) measured slow files and costs below; (4) `docs/execution/proposals/DEV-SPEED-1-tree-reuse.md`.
- Follow-ups (not built): share the snapshot across CI jobs with actions/cache keyed by the same key (CI change); apply it to `composed-application-suite.ts` installs; function-level (V8 coverage) refinement of the selector; a test-side cache for the isolated compiler (fab discovery: 30 sandbox compiles, 2.5-22 s each, each replaying the whole chain, 354 s).

## Claims
1. A restored snapshot equals the captured install: every role, membership and role setting (`pg_dumpall --globals-only`), every row of every table, and the schema up to PostgreSQL re-deparsing nested AND/OR in 8 CHECK/WHEN lines; reopening it adds no row and returns the captured identity.
2. Isolation is unchanged: each test still runs in its own container; the snapshot is read-only bytes restored into it. A miss installs for real, so each CI job still executes the install once.
3. The key hashes every migration, every source, JSON or YAML file under `packages/`, `apps/api/src/`, `apps/web/release/`, `apps/web/scripts/`, `test/helpers/` and the lockfile (working tree, untracked included), the compiled application and caller inputs, the PostgreSQL image and the format; a different input never restores another install. `NORTH_STAR_DB_SNAPSHOTS=off` restores the old path; a lane keeps the newest 12 snapshots.
4. Same outcomes: every file run both ways passed the same tests (table below).
5. The selector answers "all" for a deletion, rename, root manifest, lockfile, tsconfig, `.github/` change or any non-Markdown file no test reaches.

## Measured (laptop, 4 cores, two runs in parallel)
| File | off | on (cold cache) | tests off / on |
|---|---|---|---|
| payables (7 order-entry tests) | 457 s | 122 s | 7/7 pass both |
| staff-fresh-inflow (3 staff tests) | 596 s | 494 s | 3/3 pass both |
| 9 files in one process chain (inventory-stock-counts, price-lists, declared-list, locations, document-numbering, catalog-extras, counter-sale, staff-refund-preview, staff-books-start) | 1749 s | 660 s | 41/41 pass both, same counts per file |
- inventory-stock-counts alone: 802 s -> 146 s. staff-refund-preview was a miss (76 s vs 67 s: the key changed mid-run when the helper was edited, plus the capture).
- Restored test: install 62-71 s becomes 7-12 s (order entry), ~50 s saved per staff test. In CI the cache is per runner: up to 13 of 31 staff calls and most of the 68 order-entry call sites share a job with an earlier call; lanes keep the cache between runs (`/tmp/north-star-db-snapshots`).
- Selector over the last 55 non-docs merges: 6 narrowed below half of the PostgreSQL time, mean 51,344 s vs 57,204 s; a helper change selects 18-39 files. Cause: `composed-application-runtime.ts` imports every capability, so most product files reach every PostgreSQL test. 0 of 55 would have fit the quick tier's single sequential job, so it is not wired into `ci-selection.mjs`.
- Ten slowest files (CI estimates, s): staff-refund-publication 1000, staff-fresh-inflow 975, customer-link-decisions 940, staff-return-refund 900, workflow-condition 759, staff-stock-cycle 720, staff-receipt-payable 720, contract-signatures 700, staff-booked-inflow 675, payables 623. Seven use the two fixtures now snapshotted.
- Top setup costs (CPU profiles): base install and release verification (`verifyCompiledRelease`, `stageTenantReleaseCandidate`, canonicalize, zod parsing; 50-150 s per install); isolated compiler forks (rental discovery 5 compiles 107 s); migrations ~1 s; container start ~0.6 s.

## Decisions
- Snapshot instead of `CREATE DATABASE ... TEMPLATE`: a template lives in one cluster, so it cannot cross the container-per-test boundary; migrations are not the cost anyway.
- Selector not wired into the quick tier: measured benefit nil, and `.github/` is Critical; revisit with coverage-based refinement.
- Release verification untouched: it is the gate being tested and belongs to release activation.
- `scripts/dev/fake-docker.sh` now runs any tool for `docker exec` (dev only; CI uses Docker).
- Snapshot proof joins shard postgres-102 (265 s + 150 s estimate, under 480).

## Controls
- `dev-speed-1-restore-drops-a-grant` -> claim 1 (a restore that loses a role membership is refused).
- `dev-speed-1-stale-snapshot-key` -> claim 3 (caller inputs must change the key).

## Gates
- `tsc --noEmit` clean; eslint and prettier clean on touched files; `test/unit/affected-tests.test.ts` 5/5; `test/postgres/postgres-snapshot.test.ts` 2/2; both controls red and restored (`expected-red.mjs run`); `node scripts/regen-shared.mjs --check` current.
- Not verified here: GitHub's Docker path for `docker exec -i ... pg_restore` (the image ships the tools; first CI run proves it); full matrix.

## Test it yourself
1. `node scripts/affected-tests.mjs --files test/helpers/staff-fresh-inflow.ts` lists 22 test files; `--files package.json` prints ALL with the reason.
2. With PostgreSQL (packet LIST-SEARCH-1 setup), run `test/postgres/payables.test.ts` once with `NORTH_STAR_DB_SNAPSHOTS=off` and once without: same 7 passes, the second about four times faster.
3. Run `test/postgres/postgres-snapshot.test.ts`: it captures, restores and compares roles, rows and schema.
4. Read `docs/execution/proposals/DEV-SPEED-1-tree-reuse.md` and decide.
