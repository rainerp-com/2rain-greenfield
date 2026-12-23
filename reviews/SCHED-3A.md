Verdict: ACCEPT
667226636ed88776434c7f33d39738ca0c2b38af

Review by reading only (no database, no tests run). Base `origin/packet/BATCH-254` abe1ec436. "0237" below is
`db/migrations/0237_standing_authority.sql`. The tip differs from the record's claimed head only in the record itself.

## Blocking defects
None found.

## The questions of the brief
- **Really switched off: yes.** No route, page, workflow, AI routine or host calls `standingRunEntry`, `PostgresStandingAuthorities`
  or `scheduleWorkRegistration`; no kind of work is registered. The application's own database login may call prepare, end and list, but
  a prepared authority gives nothing. Going live needs a consumed proof (0237, `standing_authority_only_ends`), and proofs come only
  from the identity login with a passkey and are applied only by the verifier login.
- **People, AI chats, workflows, routines today: unchanged.** The audit guard returns at once unless the executor is a robot or the
  delegation is a standing authority. The company goes on the audit row only for a standing run
  (`module-runtime-interpreter.ts`, `acceptedCommand`), so today nobody sees more or less in history, exports or reports.
- **A robot as a person: no way found.** 44 columns in 32 tables refuse it; it can have no account, role, membership or grant; the host
  refuses to sign a confirmation for it; an approval request is stored in the holder's name; sole-owner and second-approver counts read
  accounts it cannot have.
- **Made or widened without the holder's passkey: no way found.** The proof is tied to one authority, company and holder, used once,
  at most five minutes old. List, revision, company and holder are frozen from the first insert.
- **Outliving a loss: no way found.** Rights changes take the policy epoch row exclusively; a run's write, prepare, end and signing take
  it shared, and signing also holds the holder's account. The guard reads everything again after its locks. I found no new lock cycle:
  schedule, then occurrence, is the same order as pause, end and save.
- **"Never a shared or remembered read": true.** The standing branch is never reusable and throws without a live connection.
- **Restated functions.** `ai_attribution_guard` is 0156's body plus one branch. `move_approval_is_person` gives the same answers as
  0222 and adds robots. BATCH-256 restates neither, so a merge loses nothing there.
- **Rights and search paths.** All new functions are revoked from PUBLIC and pin `search_path`. Both tables force row security and give no
  role any table right. Refusals of a run carry one short code and do not say whether another company's authority exists.
- **ADR-0073, sign-in item 1: the record speaks true.** All cited lines check out. It is still open.
- **Rollback.** An older program can serve the migrated database (note 9), but its migrate step refuses, as for any migration. I found
  no backup, restore or export script that lists tables.

## Non-blocking notes
1. `postgres-provider/src/request-context.ts` `callTrustedDefiner` refuses an AI chat context but not a standing one. Refuse both before
   slice 3 (the call cannot carry the authority, so nothing is gained today).
2. Author columns are neither guarded nor covered by the column test: `customization_patches.authored_by`,
   `customization_upgrades.authored_by`, `tenant_releases.created_by`, `staff_customize_review_requests.principal_id`. If a robot authored
   a design, its holder would count as another approver. Closed today: a signed-in store takes the author from the staff session, and a
   run's decision that names no company is denied. Adding the rows is cheap depth.
3. The guard sees only writes that insert an audit row. Task journal, inbox and similar do not. Harmless while no host exists; slice 3
   must hand the run's context to the operation gateway only, and a test should say so.
4. Cost for people: about five small index lookups more per audit row, and each write to a guarded table turns the whole row into JSON.
   Cheap by reading, not measured (the record says so). Measure before the first host runs.
5. The suspend trigger fires per changed row and per live authority. A large role change with many live authorities could become slow.
6. A stopped AI employee's authority is refused but not suspended, so it works again when the AI is switched back on. The audit guard
   does not ask again, under lock, for the AI's own role; only the decision before it does.
7. The schedule's owner may be another member than the holder, the signed terms do not name them, and their leaving stops nothing.
8. Prepared authorities never expire and have no count limit.
9. An older program on this database would show the decision "Let scheduled work act for you", with nothing to choose. The new program
   hides it from the list only; the decision route still accepts it for a prepared authority, with a passkey.
10. An existing lock risk now also covers routines: giving an AI a role locks account then epoch, a write locks epoch then account.
    The database would refuse one of the two; nothing goes wrong silently.
11. The "every place" test excuses three reads because "no robot has a role"; an AI routine does have one. Test them with a routine too.

## Controls and tests
- 25 new controls: each `original` occurs exactly once and each removes the protection it names. The eight AI-EMPLOYEE-S1 controls and
  the BATCH-249G one follow their text faithfully.
- `never-a-shared-read` proves that the code throws, not that a stale answer is impossible.
- `standing_change_attribution_guard` (change documents) has no control and I saw no direct test. Add one.
- The tests supply the passkey result themselves (stated in the record).

## Join notes: BATCH-256 (d8c936bb3)
- Conflicts: `ci.yml`, `schema.snapshot.json` (regenerate), `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts`. The four
  provider files and the operation gateway merge cleanly; I read the merged `current-policy.ts` and `module-runtime-interpreter.ts`:
  the standing branch still answers before SHARED-NAMES-1's "names only" reply, so a run never gets that reply.
- Renumber 0237 to 0243 or later. 30 control paths must follow: 22 of the 25 new controls and the eight of
  AI-EMPLOYEE-S1. So must the pinned reason text, the comments naming 0237, the record and ADR-0073.
- Shards 221 and 222 are taken there (up to 251): use the next free ones. This packet adds no reader rung.
- CLASSIFIED is 1629 there; this packet adds 21 to its own base. Recount rather than add. Pinned list: add `sched-3a-no-booking-yes`.
- 0237-0242 create no table and hold no new "is this a person" question. `invokeTogether` (CREDIT-PART-1) needs confirmations, which a
  run never gets: worth one line in the S10 test.

## Join notes: the five side packets
- **A silent gap.** The column test looks for names such as `human_id`, `decided_by`, `set_by`. It does NOT match `recorded_by` or
  `principal_id`, so these new columns join unguarded with a green test:
  - MARK-SENT-1: `open_item_sends.recorded_by`, `open_item_send_withdrawals.recorded_by`. Reached only through an open item grant, whose
    `human_id` already refuses a robot. Add both rows for depth.
  - LOT-SERIAL-2: `stock_tracking_switches.principal_id` (a person's one-way yes). Reached only with the owner seat. Add the row.
- **LOT-SERIAL-2** `platform.stock_tracking_owner()` asks `NOT is_ai_employee`. The "every place" test will fail until it is called there
  with a robot. The answer is already no (no seat). Better: use `is_not_a_person`.
- **SUPPLIER-CREDIT-1**: three new tables, no person column. **MERGE-RECORDS-1** and **BILL-AT-CAP-1**: no new table.
- None of the five restates a function of this packet. They do restate each other's: `stock_books_reconcile` (SUPPLIER-CREDIT-1 0237 and
  MERGE-RECORDS-1 0238) and `stock_movement_complete` (MERGE-RECORDS-1 0238 and BATCH-256 0242). The last one wins silently: merge the
  bodies by hand.
- Every one of the five starts its migrations at 0237. A guard trigger may only name a table that exists already, so put this packet
  after MARK-SENT-1 and LOT-SERIAL-2, or add their rows in a later migration.
- Table count in the tenant manifest: 316, plus 2 here, 1 LOT-SERIAL-2, 3 SUPPLIER-CREDIT-1, 2 MARK-SENT-1 (its branch still says 316).
- After the join run: both standing-authority files, `schedule-work.test.ts`, the AI-EMPLOYEE-S1 files, the approval and sole-owner
  files, `expected-red-live-target`, tenant completeness, the schema snapshot check, and all 34 changed or new controls.

## What this gives, or could later give, to whom
- **Today: nobody gets anything new.** No page, no job, no run.
- **Later, a schedule's robot:** may do the listed operations, in one company, for one owner, while its work is leased.
- **Later, an AI employee's routine:** the same, and only what its own role also allows.
- **Any owner:** may see and stop every authority of the company at once; may give one only with their own passkey and rights.
- **The workflow worker login:** may ask whom a leased piece of work acts for.
- **Nobody else:** no new permission, no new role, no wider view of history.

## Not verified
Nothing was run: full CI, races on a real database, timing, a real passkey, browser pages, backup and restore. Lock order and races are
judged from the text and the packet's two-connection tests.
