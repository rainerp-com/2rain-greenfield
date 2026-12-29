# OUTSIDE-1-VISITOR — the visitor's login, and the one reader of records behind it

Status: BUILT
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0409_outside_visitor.sql`
**The list that counts is the one in `OUTSIDE-1-NEXT.md`, for the whole batch, with the final numbers `0408` to `0412`.** This one says what stood here when this piece was read.
- New login `north_star_visitor`: it has no password, no table, no group and no special power, at most 6 connections, and no process uses it.
- It may run `outside_records` (at most 24 shown records of one view of an open door for everyone) and `outside_record` (one such record).
- New role `north_star_outside_reader`: it cannot sign in, owns the one function that reads (`outside_read`), and reads record tables but writes nothing.
- Each record table gets one right to read and one policy for that role: only the tenant and environment the function was given. No row is changed.
- New role `north_star_visitor_sessions`: it cannot sign in, and may end sessions of `north_star_visitor` and of no other login. Its job
  `outside_sessions_end` ends those open over 5 minutes, in a transaction over 10 seconds or working over 5; `north_star_workflow_worker` may run it.
- The staff login may run `outside_door_counts`: an owner sees in the preview how many records of each view go out now, or would.
- The identity login may run `outside_door_counted`: the same number beside the terms on Decisions, for the person whose door it is. It is no part of what is signed.
- Taken away: nobody may run PostgreSQL's advisory lock functions just because everybody may. Each login may run only what it needs:
  the staff application (`north_star_runtime`, `north_star_module_runtime`, and through it the two projection writers), the storage login
  (`north_star_module_materializer`), `north_star_identity`, `north_star_activation_verifier`, `north_star_workflow_worker` and the installer.
  Which function each has stands in `test/postgres/lock-rights.txt`.
- Taken away too: temporary tables in the database, and PostgreSQL's eight functions that make or change a large object. Only the installer keeps them;
  no login of the program uses one. The two functions that make a temporary table (`0063`, `0066`) run with the installer's rights and go on.
- `north_star_visitor` may fill at most 64 MB with the temporary files of one connection, and cannot raise that itself.
- No right of a person or of a role in a company changes. No login that was there gets more than it had, but for the three functions named above.
  Still closed: no password, no process, no page, no address; and without the installer's word `outsideDoor` nothing goes out.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? The blocks "Outside page" and "Show outside" say what is
  shown; the reader names no record type, page or trade. Proved on made-up types.

## What the installer does
The ordinary migration, with the staff application stopped: each record table is locked for a moment. If it refuses, no table was changed.
**A backup that is put back:** `pg_dump` keeps the rights on functions. Rights on a database it writes only with `--create` (`pg_dumpall` does so
always). So whoever puts a copy into a database made by hand runs the migrations once, as at every update: the runner takes that right away again
(`database_rights()`), whatever the database is called, and applies nothing else.

## The four small points of the review (`6bc48a57ad`)
1. **Rights.** The closed list of the visitor is nine lines shorter; "no login makes temporary tables or large objects, and a copy that was put back
   ends the same", and on a real dump put back in `inventory-backup-restore`. `communication-threads` gives itself the right for its one refusal.
2. **A count that cannot be had is left out:** after half a second at a held table, two seconds in all, page and terms say "How many records go out is
   not known now". Tested with a table held by another session, on the logins and, in the browser, with "Close now" and the terms there.
3. **A quantity shows the name of its unit** ("m2"), which is part of its digest; one whose unit has no name is left out. Looked at beside it: a choice shows its label,
   a currency its three letters, a kind is a plain word ("date"), and a stage does not go out. A text that is nothing but an ID (some built-in fields keep one) is left out.
4. **`outside_door_counted` asks whose door it is,** by session and company as the terms do, and for the installer's word. Another owner, a person
   without the right and the door of another company get nothing.

## What stands
1. A function whose owner is no superuser is held by its policy under forced row security: "the reader is held by its own policy".
2. A read asks `outside_out` (state, word, restore number, holder, plan, company), reads, and asks again; answer and place must be the same as before.
   Only "read committed". What the caller has set on its connection is not looked at and is there again after.
3. A wrong ID, a closed door, another company, the customers' door and a record that is not shown all answer with nothing.
4. What nobody signed is left out; an empty field says so; an error tells its number, never a value. Lines, linked records, pictures, totals and formulas do not appear; the preview says why, as before.

## Where the design was left, and why
- The reader looks where `outside_plans.reads` says, a new column a trigger fills with the plan. So the function that makes a plan is untouched.
- An amount carries its currency, which is part of its digest; one whose record does not say its currency is left out.
- The count is for everyone's pages only: there is no reader for customers yet. The job looks every 5 seconds, for a pass of the worker can take minutes.
- **Times**, 100,000 records of a made-up type, 200 shown, measured before the four points; milliseconds, worst in the sandbox: a page of 24: 11, right after the server started 30; one record 3; by stage 10; 5 shown of 100,000: 12. So no index.

## Tests and controls
- **PostgreSQL on `6bc48a57ad`, all green:** `outside-visitor` 24, `outside-door` 33, `outside-door-clicks` 1, `outside-preview` 30, `application-grants` 4,
  `migrations` 10, `trust-substrate` 3, `standing-authority` 15, `communication-threads` 20, `personal-inbox` 9, `schedule-inbox` 14,
  `staff-chat`, `-deployed`, `-browser` 1 each, `staff-housekeeping-work` 7, `workflow-consumer` 24, `staff-workflow-decision` 25,
  `module-storage-transition` 25, `role-shared-month` 11, `zone-data-agreement` 2, `inventory-backup-restore` 1 (with `pg_dump` and `pg_restore` of the
  sandbox's own PostgreSQL 16). Schema snapshot: compared, the same.
- **Who uses them** was found by searching program, scripts, tests and fixtures for every way to write a temporary table and for the names of the
  large-object functions. Program: none. Tests: 16 files; the ones not run here (`record-facts-many`, `booking-class-reservation`, `dispatch-exact-set`,
  the users of `workflow-flow-walls` and `first-page-world`) do it as a superuser, who keeps it.
- **19 controls `outside-visitor-*`.** Four are new, each red for its own reason alone and back: `-no-temporary-tables`, `-count-left-out`,
  `-name-of-the-unit`, `-count-asks-whose-door`. No older control quotes a line that changed; the 15 stand as on `e242163dd3` and `99fa39a9ad`.
- What takes advisory locks ran on `97b56b86e5` (86 files, 953 cases); the locks did not change since. **Unit:** 8 files, 71 cases. **Quick checks:** both parts of the types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`.
- **Architecture, the 15 files that name what changed:** green but for the four that need a real Docker, for the orchestrator: three
  "matrix ..." in `dependency-boundaries`, "matrix lock and legacy-process waits" in `repository-hygiene`. `test-lock-observability` names nothing that
  changed; here its 8th test is red as before, and it stands still at its 15th ("the foreign-process wait ..."), so its last six did not run.

## What the next pieces must know
- **The site's process (slice 6) must write every record ID enciphered:** an imported record's ID is made of its whole row. The functions here give it bare.
- That process gives the restore number too, as contacts do; these two functions ask only for the door's own. One read in one transaction, and end it.
- Piece 4 widens `outside_reads` and `outside_read`; company and tenant must stand in each new condition. **The join:** the order, DOOR-1's eight lines and `program_guard_tables()` stand in `OUTSIDE-1-WINDOW.md`, section 13.
- A later login that takes an advisory lock, or makes a temporary table, needs a grant in its migration and a line in that file, else its first lock is refused.

## Not checked
- The full combination run: GitHub's. Whether a copy put back with other tools than `pg_dump` keeps the rights on PostgreSQL's own functions; a
  database whose installer is no superuser. Large objects: no company's data was looked at, only the program. The limits under load.
