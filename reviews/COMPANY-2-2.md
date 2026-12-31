Verdict: REVISE
5353b2dc17a8f29dbcf1317eda94484ce103ddd2

**For the owner**
- A company made in any of the open ways takes goods in at once, or is not made at all. It works, also in the version that comes next (BATCH-304).
- One thing must be cured first: if a single older company cannot be prepared, the whole application does not start, for everybody. It should start, and only that company should wait.
- Nobody gains or loses a right, and no day of money or stock moves.

## Must
1. **One company that cannot be set up keeps the application from starting, and nothing says why it must.** RUN: two companies, the second without its row and refused by a rule of the table (made as the lane's own test makes one); the start ends with the database's error. `setUpCompaniesThatStand` (`composed-application-runtime.ts:2403`) lets it out of `reconcileInventoryScopeToPointer`; the start catches it, asks the same again for the version that is live (`:1649`) and fails for good. READ: Customize goes the same way after a switch (`customization-service.ts:7830`) and before every next step (`#repair`, `:7686`), so publishing and going back are shut too. I know of no data today that causes it; but before this work that company was only refused goods, and now everybody stands still.
   *Cure:* catch it per company, log its ID and the reason, go on with the next; the next start tries again. A lost connection or a stop (`uncertainFailure`) still goes out. Test: one company that cannot, one older one that can: the application starts, the second takes 10 in, the first is refused as before, and a version still goes live.

## Shoulds
- **After a switch every stock row is moved, about 15 ms each** (RUN: 100 companies 1.5 s, in one statement). Until it ends stock cannot be posted (READ, `INVENTORY_POSTING_RELEASE_MISMATCH`). It was one row, now it is one for each company. The time goes into `provision_inventory_scope`, which looks through all time zones for each row (RUN: 14.8 ms a look); only the root has to move. File it, not for this part.
- The record says `company_set_up` is for `north_star_module_runtime` "alone" and its two members. `north_star_runtime` may take that role on (`0008`), which is how the writer calls it. Say so; it opens nothing new.
- `expected-red-live-target.test.ts:836-838`: the reason "INSERT seed (0073 backfill)" slid from `calendar-backfill-verbatim` to `company-set-up-grant`.
- Record, "red without this work: not cured": say why, as under "The two red files".

## Found right
- **The design's read.** Must 1: `setUpCompany` returns for `verificationSentinel` (`module-runtime-interpreter.ts:20180`), `setArchiveState` is given the mode, `leftByUnfinishedCheck` passes by what a cut check left. Must 2: left out and said, as ruling 2 allows. Must 3: copy and asking app are in the table and in tests. Shoulds, all taken: `age(xmin)<=0`; the clock asked after the row to copy; owner's rights and search path said; `program_act_write` refused before it leaves; `reject`; `toRead: !feedback`.
- **0472.** The path is `pg_catalog, pg_temp`; tenant and environment come from the trusted settings, the table from the live plan through `%I`. Only `company_set_up` runs with its owner's rights; the other two have no login. `age(xmin)<=0` holds for the write itself and under a savepoint. It can let through a company that somebody else has just finished, and a very old one after two thousand million transactions; then it only adds a missing row. A switch waits for the write (`hold_business_write_fence`); both orders are tested. All settings are the first company's but `negative_stock`.
- **Start:** 100 companies without a row cost under half a second, once; after that one question. What a check left is asked for again at each start, one query each.
- **Who writes a company:** `insertRecord` and the restore; beside them only the first company of an installation (`provisionDefaultLegalEntity`), which the installer sets up. No other.
- **First page:** falls back only to a company this person may open, never in the answer to a press, never for a record all share.

## The two red files: red on 3f4df9ca5b too, with the same errors
- `inventory-backup-restore`: **the sandbox.** `fake-docker.sh` answers `docker exec ... pg_restore` with `pg_isready`, so nothing is restored. With a stand-in that runs the real program it is green on both commits (RUN).
- `proof2-repair-stock`: **the program and its test, not the sandbox.** It presses `bookkeeping_books_start_set`, which that made-up design does not place on a page; since BOOKS-PARTS-1 (`unplaced.ts`) such an act is retired. BATCH-304 does not cure it: red there with the same error (RUN on the join). Its own cure, outside this packet: that design places the button.

## Notes for the join (BATCH-304 at 11c58c2e7f; its next commit, 265439954b, changes tests and lists only, with the same conflicts)
- Conflicts: `ci.yml`, `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts` (lists) and `setArchiveState`. There, inside `if (!archive)`: `requireOwnCode`, then `requireTreePlace` if `linksJudged(mode)`, then `setUpCompany` last. `insertRecord` joins by itself, in the right order.
- Without a conflict and wrong: two migrations 0472. `regen-shared --after-merge` makes ours 0498 and carries the test and the controls along; three bare numbers it names are for the hand. The schema pictures have to be made anew.
- Erasing rules: no new table, so no line is owed. No test of 304 gives a company a clock from the beginning after it is made; those left begin in 2000, 2020 or 2026, which stays allowed.
- RUN on that join: `company-set-up-together` 8 of 8; `company-set-up`, `record-table-writes`, `app-alone`, `steps-that-stay` 29 of 29; all controls still name live text.

**RAN** (Node 22.22.2, PostgreSQL 16 through `fake-docker.sh`): the four files, green (11, 8, 1, 1); all eleven controls, each red for the reason it names, and restored; the two red files on both commits; my own trial of starts. **READ:** the whole difference, the joined writers. **NOT CHECKED:** both type checks, eslint, the 88 neighbours, the browser walk, the real sign-in, 304's own tests on the join.
