# STORAGE-DEADLOCK-1: 40P01 while a change's storage is prepared

Read-only investigation, 2026-12-22. Tree read: b242149d0 (packet/BATCH-251L), compared with main 817c849c7 and 250's base a90d7caec.
Nothing was run: no test, no container, no reproduction. PostgreSQL facts were read in the REL_16_STABLE source; the pinned test image is PostgreSQL 16.15.
`MSM` = packages/postgres-provider/src/module-storage-materializer.ts. `CS` = packages/postgres-provider/src/customization-service.ts.

## 5. Recommendation (first, because it decides the merge)

**Not a blocker for batch 251 (PR 350). A follow-up, soon.**

- The faulty statement order is on main already and dates from July 2026 (section 3). Batch 251 neither added nor widened it.
- The failed preparation is one transaction and rolls back whole. No business data is at risk (section 2).
- PR 350 still needs its own green full run. Running it again is honest here: the red is explained and not caused by the batch. It can come back at random in any test that publishes many times.

### The fix (small, no retry)

Take the table lock BEFORE the GRANT that touches that table's catalog row. In `createManagedTable`, before MSM:2148:

    await client.query(
      `LOCK TABLE north_star_module.${quoted(legalEntityMaster.physicalTableName)}
         IN SHARE ROW EXCLUSIVE MODE`,
    );

- This is the lock CREATE TABLE takes two statements later anyway, so the order between tables does not change. Only "catalog row, then table" becomes "table, then catalog row".
- With it, autovacuum already on the table holds nothing we own and waits for nothing of ours. We wait for it. After one second PostgreSQL cancels an ordinary autovacuum that blocks someone (proc.c:1353). An anti-wraparound vacuum is not cancelled; we wait for it to end, as today.
- An autovacuum that arrives later skips the locked table (autovacuum.c:2982, SKIP_LOCKED).
- Permission: LOCK TABLE needs UPDATE, DELETE or TRUNCATE on the table (lockcmds.c, LockTableAclCheck). The storage role owns the table and keeps UPDATE: MSM:2342 removes only DELETE, TRUNCATE, REFERENCES and TRIGGER. The same role already runs LOCK TABLE at MSM:1548, 1987 and 3330.
- Cost: when the new table already exists (a second company preparing the same type), CREATE TABLE IF NOT EXISTS takes no lock on the company table today. With the fix, writes to the company table wait until that preparation ends. Reads and foreign-key checks do not. Company records change rarely; acceptable.

Same pattern, same packet:

| Place | Table that needs the lock first |
|---|---|
| MSM:1628, addForeignKey | The referenced table (item, location, ...). Lock source, then target, in one LOCK TABLE: the order ALTER TABLE uses now. **In a live company this matters most: these are busy tables that autovacuum visits often.** |
| MSM:2392, period-lock trigger | company table |
| MSM:2450, companion table | movement table |
| MSM:2547, 2959, 3180, triggers | movement or fact table |

Safe already, no change: MSM:1526, 2236 and 2283-2342. An ALTER TABLE on the same table ran just before in the same transaction, so the lock is held.

**Trap:** the storage role loses UPDATE on the companion table (MSM:2520-2524), so LOCK TABLE there fails with 42501. MSM:3180 can name a companion. Lock there only when the table is not new in this plan and is not a companion; a table created in the same transaction is already locked.

Why not a retry: a retry would work, because the transaction is whole and can be repeated. But it hides the wrong order, costs at least a second each time, and leaves the start-up path to handle separately. The order is wrong and cheap to put right.

### The test

In test/postgres/module-storage-transition.test.ts, which has `waitForTableLock` (line 6799) and a company-table fixture (line 2404). No real autovacuum is needed; a second session plays its part in a fixed order.

1. Session B: BEGIN; `SET LOCAL deadlock_timeout='30s'`; `LOCK TABLE <company table> IN SHARE UPDATE EXCLUSIVE MODE`. That is the lock ANALYZE holds.
2. Session A: `prepare()` of a change that adds a company-owned record type, on a materializer pool with its own application_name.
3. Wait until A is seen waiting for ShareRowExclusiveLock on the company table (`waitForTableLock(..., false)`). This holds with and without the fix.
4. B at once: `ANALYZE <company table>`, then COMMIT.
5. Assert that B finished, that A returned a prepared generation, and that `pg_stat_database.deadlocks` did not move. The counter helper is at test/postgres/unit-stock-custody.test.ts:613.

Repeat for addForeignKey: a new type that links to an existing one, with B on the linked table.

**Expected-red control:** remove the new LOCK TABLE. B's ANALYZE then waits for A's transaction (A already ran the GRANT) while A waits for B's table lock. A checks after one second and fails with "deadlock detected". Declare that text. One control for createManagedTable and one for addForeignKey. These steps are reasoned from source; the packet must measure both the red and the green.

### Two test-only repairs worth making in the same packet

1. `prepareLineStockWorld` (test/helpers/line-stock-world.ts:68-86) must close `opened` and `app` when a publish fails. That turns a 30-minute hang into a plain red.
2. On failure, print `error.detail` and `docker logs` of the test database. PostgreSQL logs both parties of a deadlock there. That would prove or refute the identification in section 1.

## 1. The statement, the locks, the second party

The stack is `ship` at line-stock-world.ts:86: the seventh and last publish of the set-up, the "Lines take stock" change. It creates new company-owned tables (packages/customization/src/apply/line-stock.ts:727).

MSM:2153 is `CREATE TABLE IF NOT EXISTS ...` with a foreign key to the company table (`legal_entity`, MSM:2122-2129).

**Our side, in order, in one transaction:**

1. MSM:2148 `GRANT REFERENCES ON <company table>`. This rewrites the company table's row in pg_class and takes NO lock on the table itself (aclchk.c:676, NoLock). Until we commit, anyone who must update that row in place has to wait for our transaction.
2. MSM:2153 CREATE TABLE. Its foreign key asks for SHARE ROW EXCLUSIVE on the company table (tablecmds.c:9871). That conflicts with writers and with VACUUM/ANALYZE, not with reads or foreign-key checks.

**The other side, autovacuum on the company table:**

1. It takes SHARE UPDATE EXCLUSIVE on the table (analyze.c:155, vacuum.c:2075).
2. At the end it updates the table's pg_class row in place (analyze.c:644, vacuum.c:1431). If an open transaction changed that row, it waits for that transaction (heapam.c:6277). PostgreSQL has done so since 16.5.

We hold the row and want the table; it holds the table and wants the row. We usually start waiting first, so our one-second check fires first and we are the one cancelled. PostgreSQL's habit of cancelling autovacuum instead does not help: a true cycle is reported as a deadlock before that rule is reached (deadlock.c:228-242, 275).

Only the first new table is exposed. After it, we hold the table lock and autovacuum skips the table.

**Why it is rare, and why here.** Autovacuum looks at a table after about 50 changed rows, and each database about once a minute. Every publish creates, changes and archives trial companies during verification (release-verification-service.ts:4232-4290), so repeated publishes reach that number. On this slow runner a publish took about 62 s (36 s in the good run), close to autovacuum's one-minute rhythm. The overlap needed is only the length of one ANALYZE.

**Other candidates, and why not:**

| Candidate | Verdict |
|---|---|
| Staff worker, settle and converge passes | Not started by this test |
| Workflow scheduler, address worker | Off: composition-root.ts:281 and 296 need an option or a variable this test does not set. The scheduler option is absent from line-stock-world.ts:68-72 |
| The app's own runtime | Started and seeded, then idle; no request is sent before the set-up ends |
| Another preparation | Excluded by the one storage lock (MSM:7999-8015) |
| Verification clean-up of the publish before | Awaited, not left running |
| An idle transaction in a pool | None found. It would block us, not wait for us, so it cannot form a cycle |

**Proved (code, log, PostgreSQL source):** the statement; the locks on both sides; that these two orders form a cycle; that nothing in the test's own code writes at that moment.
**Inference:** that the second party in this run was autovacuum on the company table. It is the only party found that fits, but the server's log was not kept, so its name is not on record. The number of changed company rows is estimated, not counted.

## 2. In the product

**Yes, it can happen.** Autovacuum runs in every normal PostgreSQL. Any change that adds a company-owned record type, or a link to an existing one, has this window. It does not need the staff worker or a second person.

| Where it strikes | What happens | What the person sees |
|---|---|---|
| Staff review request (CS:4395-4410) | 40P01 is not in the "wait" list (CS:1426-1433), so it counts as RETRY: asked again on the next pass, refused as INTERNAL on the third failure (0207_staff_review_requests.sql:314-315) | Usually only a delay. Three in a row is very unlikely |
| Platform upgrade staging (CS:4977-4997) | Known as transient (CS:1107-1110); repeated on the next pass, remembered as a failure on the third in a row | Usually nothing |
| Go-live of an approved change (MSM:808-820), for example a new link between existing types | The storage step returns RECONCILING, which CS:5781-5785 turns into CUSTOMIZE_ACTIVATION_FAILED. The worker does not list that code as "waiting" (staff-decisions.ts:652-658), so it counts as one of the five failures before the worker gives up (staff-decisions.ts:271, 448, 502-509). The next pass picks the same storage up again (MSM:642, 662) | "the storage change did not become ready: RECONCILING", then normally live on the next pass |
| Local Customize screen, Approve (customize-screen.ts:1632, 1700, 3598) | Not repeated | "That did not work" with the bare words "deadlock detected". Pressing Approve again works, but nothing says so |
| Server start with a new release (composed-application-runtime.ts:1001) | Start fails with the database error | The operator must start it again |

**Half-prepared generation: no.** `prepare` is one transaction from MSM:307 to its COMMIT, and the generation row is written inside it. The error path rolls back and returns the connection (MSM:555-561). The storage lock ends with the transaction; the release lock is freed in `finally` (composed-application-runtime.ts:1741-1748).
A go-live is different: each step is its own transaction. A failed step leaves the generation marked RECONCILING, which the next pass accepts, and no half-done step.
**Stuck request: no.** The wait ends after about one second.
**Data at risk: none found.** No business row is written by either party. If autovacuum loses instead, it repeats its statistics later.

A separate, older exposure remains after this fix: a preparation that locks several live tables can meet a business write that locks the same tables in another order. Ordinary writes repeat once on 40P01 (request-context.ts:72-92). Nothing in this log points to it.

## 3. Who introduced it

**Older than both batches.**

- The GRANT-then-foreign-key order came with the storage plane: d8b77fbe4 (2026-07-23) and c26a749d0 (2026-07-29).
- It is on 250's base a90d7caec, on main 817c849c7 (MSM:2100 and 1619 there) and on b242149d0, unchanged.
- 250C is in this branch, not in main. In `prepare` it adds reads of older plans BEFORE the first GRANT, so outside the window, and a lock time limit in `convergeInertTable` (MSM:1984), which this test does not reach.
- 251 changes no statement in `createManagedTable` or `addForeignKey`. The approval test, its helper and the verification service are identical to main.

So the passes at cacd284d7 and the failure at b242149d0 differ by timing, not by code.

## 4. Why the test process hung

`prepareLineStockWorld` starts a real web server (line-stock-world.ts:68; it listens at composition-root.ts:380) and returns the `close()` that stops it (line 460). The publish failed before the return, so nobody held that `close()`. The test's own `finally` (approval-composes.test.ts:743-746) starts only after the helper returns.

The database container was removed, but **the listening HTTP server kept Node alive** until GitHub's limit. The two sets of database pools were also left open; their connections end with the container, so they are not the lasting handle. This is read from the code, not from a handle dump.

**A real server does not hang from this.** It stays up because it should. The failed request ends with an error, its connection goes back and its locks are freed. A failure while the server is starting is reported, and what was opened is closed (composition-root.ts:385-393).

Six other PostgreSQL test files call the helper directly (line-stock, line-stock-hold, line-stock-hold-window, hold-writers, hold-edit, item-flow); move-kind and move-kind-marked use it through test/helpers/move-kind-world.ts. A publish failure inside the helper would hang any of them the same way.
