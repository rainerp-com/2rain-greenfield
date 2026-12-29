# DOOR-1A: a company's own program reads one list through a door of its own

Status: CODE FINAL (slice 1a, closed, second round after the read at 04997dfca; joins when BATCH-286 is built)
CI tier: pull request
Branch `packet/DOOR-1`, slice 1a of `DOOR-1.md` (design accepted at 4220e59b2 with five changes, all taken). Critical: rights, company separation, keys. Migration 0403 here, because the stream may have no gap; 0450 is kept for it.

## For the owner: new logins and grants (exact; compared with the database by a test)
Nothing is open: no login has a password, no command or port starts either process, no page makes a key. No person and no existing role gains a right.

| New | Who | Does | In plain words |
|---|---|---|---|
| login `north_star_door`, at most 5 connections, no table right | the front | the next two lines | The process that will face the internet can do these two things and nothing else. |
| `connection_call_open` | door | writes a pass, or a count | A right key gives one pass, for one call, for 30 seconds. |
| `connection_call_refused` | door | writes a count | Refused calls are counted, so the company sees them. |
| login `north_star_program`, at most 10 connections | the part that answers | the next two lines | The part that answers apps has its own name, so that it can never leave a trail row, a yes or an approval in a person's name. |
| membership of `north_star_program` in `north_star_runtime` | the same | reads under the same row policies, runs the same functions; writes three tables of the platform only: its call, what it refused, its trail row | It works with the rights of the application, under its own name. It can sign, approve and post nothing and change no setting: every other table of the platform refuses it by name, whatever function it runs. |
| `connection_pass_take`, `connection_call_principal`, `connection_call_close` | program | takes the pass once; asks at every step whose call it is; ends it | It learns from the database who calls, and is stopped at once when the app is switched off. |
| `connection_key_put`, `connection_key_end`, `connection_calls_list` | `north_star_runtime` | writes, reads; asks the owner's seat and a person | The owner makes and ends a key and sees refused calls. |
| the tick `northstar.programs:permission.shared_read`, for one type | a role of an app | reads | An app may read a type that all your companies share, with every field of it, also those you added. What items cost stays hidden without its own right. Off. |

What remains if the part that answers is taken over: it can read, and change without a trail row, the records of every customer kept in the same database, as the pages' own login could. It cannot leave a trail row, a yes, an approval, a right, a posting or a setting in anybody's name, and it cannot make a key. (The read of the code still counted settings; since then every platform table refuses it.)

## RULE ZERO: which blocks make this, and can a company build the same without us?
The door serves the lists of a company's own design, on every type; it draws nothing. A role is an ordinary role. No app, type or trade is named; the tests use Zibbets and Quillons.

## Claims
1. An app reads one list page by page and equals the staff's list; a hidden company, a missing tick, a wrong list and an act all answer "Nothing here that this app may use."
2. The company comes from the connection, never from the call. A membership of an app names its company; the database refuses any other, and none.
3. A shared type is told only by its own tick, in the same role as the read, and only to an app.
4. A pass is taken once, also by two at once and after a rollback. The handle is good for one request, for 60 seconds, until closed.
5. Off, or a key that ended, stops the next step, also in the middle of a page; it waits for a write under way.
6. The answering login writes three tables of the platform and no other. It may run 516 functions with rights of their own; a test reads what each writes from the installed database and holds it to that. So it posts nothing, says no yes, gives no right, makes no key and changes no setting. On it nobody is a person in their own name.
7. "Who acts" has one closed answer in TypeScript (`whoActs`); 21 SQL functions that still ask about one kind alone are listed with their reason against the installed database.
8. Whatever asks for a login by name (20 functions, no policy, no trigger) asks this one no less than a person; each is listed with its ruling, with a test of each kind. Neither new login writes a parameter into the server's log.
9. A connection whose sealed keys another login opens takes no key of a program.
10. A wrong key never uses up the app: only the source waits, and it is stopped before the database is asked.

## Done when
`test/postgres/program-door.test.ts` (21), `fixed-assets.test.ts` (a real asset, both logins), over a port, a socket and both real logins; `test/unit/program-door.test.ts`; `test/architecture/who-acts.test.ts`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Run again after the guard on every table: `fixed-assets-product` 19, `standing-authority`, `connection-core`, `application-grants`, `current-policy`, `daily-step`, `-run`, `ledger-close`, `ledger-books-by-hand`, `workflow-proposals`, `hosted-card-collection`, `module-storage-transition`. The other files below ran on heads from 17f59a0a2 on, before it; it asks one comparison of everybody else.
- New: `program-door` 21/21 (PostgreSQL), `fixed-assets` 25/25, `program-door` 7/7 (unit), `who-acts` 2/2.
- PostgreSQL files that rest on what changed, all green: `standing-authority` 15 (its list has the new owner's question), `-run` 6, `daily-step` 24, `-run` 4, `-faults` 4, `connection-core` 58, `current-policy` 2, `read-snapshot` 3, `held-session` 6, `ai-employee` 11, `hosted-card-collection` 1 (a card settlement still lands), `role-shared-parties` 14, `workflow-proposals` 11, `-kept` 5, `module-runtime` 27, `rate-price-form` 9, `stock-account-setup` 2, `staff-owner-seat-boundaries` 2, `-journey` 1, `staff-second-approver` 1, `staff-sole-owner-approval` 2, `staff-approver-raise` 1, `prepared-bills-safety` 10, `sales-tax-clicks` 14.
- Files that list who holds a right, all run: `application-grants` 4, `ledger-journal-core` 41, `ledger-books-by-hand` 50, `ledger-close` 23, `ledger-document-post` 24, `document-tax` 14, `business-calendar` 22, `bill-receipt-balance` 1, `module-storage-transition` 25, `work-log` 21, `labour-cost` 10, `taken-claims` 10, `signed-move` 10, `signature-slot-consent-floor` 12, `workflow-record-transitioned` 8, `engine-role-binding` 5. They now hold the answering login to exactly the rights of the pages' login (`member-login.ts`).
- 99 unit files that name an edited file: 1,241 pass. `workflow-host` passes alone (under load its processor limit ran out). Architecture: all 55 files, but for the tests that need a real Docker or the matrix lock (in `dependency-boundaries`, `repository-hygiene`, `test-lock-observability`).
- Red on the untouched base d138775116 too, so not ours: `link-set-later` (order of a list), the first test of `tax-catalog` (the starter rates), `staff-receipt-payable` ("cannot be merged yet"), and two type errors in `workflow-record-created-approval.test.ts`. Everything else type-checks. eslint, prettier, `regen-shared --check`, `check-schema`, `check-expected-red.sh` are clean.
- Speed, sandbox, other tests running: a call 11 ms (median of 100, five records); 10,005 records in 101 calls in 1.6 s. The first call after a start reads the release: 0.6 s.
- **Not verified:** full CI; a new release going live while the answering process runs; 10,000 calls a minute beside the staff pages (1b); TLS and where the front would stand; the replay snapshot was not made again (no module table changed).

## Controls
20 new, each red and restored on the last code: `door-1-` key-of-this-connection, pass-once, same-request, off-is-asked, write-holds-the-connection, nobody-on-that-login, no-yes-on-that-login, no-trail-as-a-person, trail-needs-its-call, never-the-person-behind, trail-of-its-company, stands-in-its-company, never-stands-for-a-person, shared-needs-its-tick, shared-in-one-role, shared-for-programs-only, no-key-for-anothers-kind, books-nothing, every-table-refuses-it, closing-only-looks.
Older ones that an edit moved or a rewritten function carries, red and restored again: `sched-3a-no-minted-yes`, `-never-a-person-column`, `-one-person-predicate`, `daily-step-no-definer-call`, `t2-yes-of-a-person`, `company-query-robot-answered`, `stock-setup-person-only`, `sole-owner-seat`, `ai-own-settings-owner-only`, `ai-no-policy-write`, `ai-no-staff-decision-authority`, `calendar-session-scope`. INT-1a lost one kill: its function is gone.

## Test it yourself
Nothing is on any page. With PostgreSQL: `node --import tsx --test test/postgres/program-door.test.ts` (80 seconds). The test names are the rules in plain words.

## Decisions, and what is left
- The answering login has 10 connections, not 8: four calls that may each need two, and two that write refusals at once.
- Nothing is deleted: the row of a call serves a later one after its minute, refusals stay and the last 90 days are shown. The rule against deletes was not widened.
- The read asked for the guard on three tables. This login could run 185 functions that write without a trail row, so the rule is turned round: every table refuses it, three are open. **A migration that makes a table calls `SELECT north_star_internal.program_guard_tables();` at its end**; the test says so by name. Whoever joins this packet puts 0403 last, or calls it once more.
- `connection_add` still asks `connector_configure`; a key asks the owner's seat, so without the owner nothing can call. The one ruling for every connection comes with the yes, in 1b.
- The principal of a connection that never had a key may still write on the channel IMPORT, as 0150 planned.
- In this slice a program's policy answers reads only, whatever its role holds.
- A control of this packet must not put `$$` in its replacement: the runner turns it into `$` and breaks the migration.
- `connection-core.test.ts`: the principal is read, no longer set. `ci.yml` changed only by `regen-shared` (a new test file).
- Three older controls switch their check off in place now, because 0403 stops when a text it exchanges is gone.
- **1b begins with this:** the database itself ties the answering login to the customer and the company of its live call, not a setting of the transaction, with its cost on a list of 10,000 and on a report. Before that nothing is opened.
- The yes in 1b says: a shared type shows every field, also those you added; what an app read leaves no trace, only when its key was last used.
- Owed by the door for outside people: its test that an app is no owner there.
- Also left for 1b: `program` in the role, the owner's yes and its sentences, change-over of keys, all lists and reports, the source of failed calls, the kit.
