# CI-SPEED-5: a prepared company for the tests that open one (slice 1: measured, designed, proved; nothing converted)

Status: STOP (slice 1 ends here by its brief; slice 2 waits for the orchestrator's go)
Branch `packet/CI-SPEED-5` from `eee281047`, `origin/main` `96d3ec037` (batch 270) merged. No migration, product file, grant or `.github/` change.

## Start
- Exists: `prepared-template.ts` clones one database inside one container; only `test/agent` uses it. `withStaffBrowser` and `withOrderEntryFixture` install the whole release in a new container on every call.
- Missing: any reuse for those two, and proof that reuse leaks nothing.
- Slice 1: `test/helpers/prepared-cluster.ts` (no caller yet), the leak proof, the figures, the list. Slice 2: converting.

## a. Measured
Hosted = logs of run 51752988199 (all 507 PostgreSQL jobs). Sandbox = this machine, two or three files at once.
| One call | seconds |
|---|---|
| Real install, sandbox | 95 alone, 118-130 beside others |
| Hosted, order call with almost no test (`inventory-stock-counts`) | 126 whole; the install is about 118 of it |
| Making the backup (126 MB), once per key | 2 |
| Starting a checked copy, sandbox | 3 (start, SHA-256, both fingerprints) + 1-2 to open the runtime |
| The test itself | 1 to 1,000 |
- 222 files reach the two helpers (174 name them, the rest through other helpers): 276 calls, 1,250 of 4,832 hosted job minutes; about 543 of them are installs.
- One file with one call gains **nothing** from a template of its own (it even pays 2 s). That is 74 of the 93 files that may use one.
- Prototype (scratch copy, not pushed), real files on the converted helpers: `inventory-stock-counts` 6/6 in 176 s (hosted now 767). Five order files on one backup, a process each: 35/35 tests and subtests, 354 s (hosted now about 2,190). `staff-sole-owner-approval` 2/2, `staff-books-start` 2/2, `staff-pickers-browser` 1/1.
- Long publishing files, unconverted and converted side by side: `staff-settle-failed-go-live` 764 -> 612 s, `staff-held-money` 614 -> 508 s, all green. A copy does not slow publishing.

## b. Design
- **What is copied: the whole cluster, not a database.** The first call for a key installs as today, closes the runtime, takes `pg_basebackup`, goes on. A later call starts its OWN container on a copy. `CREATE DATABASE ... TEMPLATE` costs about the same (0.2 s + the same checks) but shares roles, passwords and server settings, and renames the database (25 files name `postgres`). So: one container per call, as today.
- **Where the backup lives:** a directory the shard's runner (`run-postgres-suite.ts`, slice 2) makes, passes on as `PREPARED_CLUSTERS_DIR` and removes. Without it, a directory of the test process, removed at exit. Nothing outlives the job; no cache across commits.
- **Key:** application bytes, every migration's bytes, PostgreSQL image, recipe (which helper, seed profile). **Checks at every start:** the backup's SHA-256, `databaseFingerprint`, and `clusterFacts` (roles, settings, large objects...). Any difference: `PREPARED_CLUSTER_REFUSED`.
- **May use it:** `withStaffBrowser` without `initial`, `afterInstall`, `deployed`; `withOrderEntryFixture` with the checked-in release, `demo` seed, no approvals. **Always the real install:** those options; `from-blank-purchase`, `from-blank-sale`, `staff-owner-seat-journey` (the claim is the install); `staff-approver-raise`, `staff-owner-activation`, `staff-owner-activation-recovery`, `staff-review-recovery`, `staff-worker-wake`, `tasks-survive-today` (roles, sessions, server settings).
- **What changes for a converted call:** its runtime opens on an installed release (a restart), never on the installing runtime, and the rows are as old as the backup, at most one shard's length.

## c. Proof (`test/postgres/prepared-cluster-leaks.test.ts`, 6 tests, in the PostgreSQL inventory suite)
The writer leaves 21 named traces and must see all 21 itself, else the look is worthless. The other call must see none: after the writer; before, beside (writer's sessions open) and outliving it; and as two processes in both orders. The writer changed 96 tables in all 3 schemas; 297 empty tables take no empty row (each schema also gets a new table).
Wider than one database, each in the call's own container, so nothing is reset: roles; memberships; passwords; role settings; database settings and grants; server settings (`ALTER SYSTEM`); other databases; tablespaces; replication slots; prepared transactions (switched on for the proof); sessions; server files; published port. Also traced: rows, sequences, schema objects, table grants, large objects, temporary tables, advisory locks, LISTEN/NOTIFY.
The Node process: files of a shard have one each, so environment, module state, clock and ports start fresh (proved). Two calls of one file share it, as today: a changed environment, directory, clock or open port is refused by name (`PREPARED_WORLD_LEFT_BEHIND`); **module state is shared there and cannot be listed**, exactly as now.
Refused: one changed byte in the backup, a changed role, a changed database fingerprint.

## d. What I would convert (hosted minutes; 115 s saved per reused install, less where a call is shorter)
| Group | Files / calls | Now | Saved: own file only | Saved: shared in today's shards | Saved: files repacked by key |
|---|---|---|---|---|---|
| 1 order entry, checked-in release | 39 / 67 | 140 | 48 | up to 69 | 109 (31 shards -> about 4) |
| 2 staff, checked-in release | 54 / 68 | 360 | 27 | 27 | 64 (54 -> about 33) |
| **1 + 2** | **93 / 135** | **500** | **75** | **up to 96** | **about 173** |
- Group 1: acct-doc-baseline backend-terminated catalog-extras catalog-planning-fields commercial-totals confirmation-grant-survive counter-sale customer-credit document-numbering expected-receipts inventory-documents inventory-stock-counts inventory-stock-counts-posted inventory-valuation item-stock list-search-key locations merge-records order-lists order-lists-supply order-pages payables period-lock-commands price-lists (1 of 4 calls) price-picker-browser purchase-order-ending receivables replenishment role-choices shared-list-names shared-names speed-fixes stock-tracking stock-tracking-clicks stock-tracking-many stock-tracking-trade supplier-return task-journal-labour tasks-refused.
- Group 2: bank-receipt-ai-provider customize-ready-to-draft customize-release-switch decisions-title-reads narrow-screens-staff returned-amounts-review role-choices-role shared-names-role starter-install-guard tasks-survive-staff, and staff-: assistant-record assistant-spending booked-inflow books-start chat chat-browser closed-go-live-notice customize-page deposit-settlement field-preview fresh-inflow guided-refund-review held-money label-key-review open-kinds open-sets part-returns part-returns-new pickers-browser published-assignment-part-1 published-assignment-part-3 receipt-payable record-additions refund-credit refund-draft refund-preview refund-publication refund-settlement return-refund review-approval-change review-lapse-race review-requests revise-after-lapse same-label-other-type second-approver settle-failed-go-live sole-owner-approval stock-cycle stock-planning-part-1 storage-refusal supplier-confirm-negatives supplier-settlement supplier-shared-review upgrade-settles.
- Not proposed: `deployed` (73 files) and `initial` (32): the brief keeps them real. Allowing them would add about 33 minutes after repacking: most have a release of their own or fill a shard alone. Order calls with their own release: at most 4 minutes.
- **93, not the owner's 61:** counted by running all 227 candidate files up to each test's first open and reading its options and release. I cannot derive 61 from the tree. A second open inside one test is not counted.
- **The longest shard does not get shorter.** It is `whole-shop-rental` (20.2 min, one `deployed` call), then `whole-shop-appliance` (19.4). This saves machine minutes (about 3.6 % of 4,832), not waiting time.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
Leak proof 6/6 (169 s, on the merged tree). prepared-template unit 3/3. test-reachability 25/25. dependency-boundaries: the 5 tests on the touched starter 5/5. Typecheck 0 errors; eslint, prettier clean; `regen-shared --check` current.
repository-hygiene 12/13: `matrix lock and legacy-process waits` needs `docker ps`; the same red without this change.
prepared-world-template (not changed here; its starter was): green in two of four runs. The other two failed on `terminating connection due to administrator command`, in a different test each time; without this change green in two of two. The likely cause is its forced database drop under load; not proved.

## Not verified
- **Real Docker.** The copy starts through `--volume`, `--entrypoint sh` and `docker exec pg_basebackup`; here `scripts/dev/fake-docker.sh` stood in. Run `prepared-cluster-leaks` once on GitHub before the go.
- The minutes in d are a projection. Controls: none (outside the five areas).

## Decisions and what slice 2 needs
- The proof sits in the inventory suite (9.8 min, limit 30) because a general shard would reorder the generated list in `ci.yml`. Repacking in slice 2 rewrites that list: a `.github/` change with its own review.
- Question for the go: groups 1 and 2 with repacking (173 minutes), or only within today's shards (up to 96, no `.github/` change)?

## Test it yourself
PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/prepared-cluster-leaks.test.ts` (about 3 minutes): the first test installs once, the others start on copies in seconds.
