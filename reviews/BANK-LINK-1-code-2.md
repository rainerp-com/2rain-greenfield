Verdict: ACCEPT
c78ff2e59d7399bc295c42c08cd47c9424ebb139

Read by git only: the difference from 4f9240bf58, and the parts of the file it touches. Nothing was run; what ran green is the lane's own word in section 9 of the record. All three musts are cured, shoulds 1 to 10 are taken, and no login or role has gained a right.

Files: `0414` is db/migrations/0414_outside_rows.sql; `work.ts` is packages/postgres-provider/src/outside-rows-work.ts; `walls` is test/postgres/outside-rows-walls.test.ts.

## Musts

None.

## The three musts of the last read

**1. A line of another connection taken back: cured** (0414, `bank_lines_rows_follow`). The trigger now asks which connection the coming-in is of, and compares it with the row's own connection.

| Case | What happens to the rows |
|---|---|
| A has ended, B rests on A's line, A's coming-in is taken back | A's row is left, by name. B's row waits and is counted with its amount |
| B's own coming-in is taken back after that | B's rows on B's own lines are left, by name. A row of another connection on such a line waits |
| B's line had replaced A's, and B's coming-in is taken back | A's row waits for a moment and goes back to A's line when that stands up again, in the same act |
| A file had brought or replaced the line, and the file is taken back | every connection's row waits. If an older line stands up again, the rows go back to it |
| A's coming-in is taken back while a later file or connection has replaced its lines | refused as before; the later one goes first |

The first case has a test, a second answer that brings the 250.00 in again, and a control. The other four were followed in the code.

**2. Days before the first one wanted: cured** (0414, `bank_rows_write`). The claim begins at the later of the two days. When the last whole day lies before the first day wanted, both days stay empty and `whole` is false. An answer by a person claims no days, as before. The test has the two coffees of the example, the question at the edge, and the case with nothing to claim. There is a control.

**3. An answer the database cannot read: cured** (work.ts:145-150, 264-271).
- Only errors of class 22, the class for data, are called the service's fault. A lost connection, a lock, a deadlock, a full disk and a missing right are of other classes: they are thrown and logged by name and code, and the connection is not called broken.
- After one such answer the connection is broken with `contract`, `unreadable`, nothing of the page is kept, and the next asking is a day later. A second one is the same break and the same single notice.
- Tests: a zero sign in the words, in the number and in the bookmark, and half a sign; the notice once; no line in the worker's own log.
- One thing is left, in the database's own log: should 1.

## The shoulds that were ordered

| No. | Cure | Test |
|---|---|---|
| 1 new key during an asking | the ticket of that asking is taken away; its answer is refused as overtaken | yes |
| 2 a service without an end | broken after a day of pages, begun again from the last good place | yes; a stop in between starts the day anew |
| 3 the circle of taking back | names the connection to end first, on the page and in the refusal. It speaks only where the act was refused already, so nothing new is forbidden | yes, both ways |
| 4 paused or stopped by the older act | the list says so | yes |
| 5 a company that is no longer active | asked at the beginning and at the answer, for every kind of row, and said | yes, both |
| 6 a slow service | each service has its own round, and twenty connections each | yes |
| 7 a first day far back | ten years at most, on the page and in the database | yes, both |
| 8 the general list | the register names the function that shows the row, and the act beside the buttons; the list no longer names the bank's table | yes, with a made-up taker |
| 9 missing tests | the other worker's key, no key for the serving login, a matched line, 501 rows, a ticket that ran out, a second customer, the guard by itself, control for another account | yes |
| 10 the tick "prepares the month" | in the record | words only |

## "The two sources ask their host list whole"

This is about lists inside the program and has nothing to do with computers or addresses. The host list is the list of a company on which such a source is placed. Before, a person who may see only some records of that list would still have been told what the source says. Now only a person who sees the whole list is told. This is the rule for every other source, and it only takes away.

About outside hosts nothing changed. The transport, its allowed addresses and the contract are not in the difference. No service is in the register, no program part starts the worker, no transport is bound, and no app file changed except the refusal words. Nothing can be reached now.

## Rights, by the schema snapshot

- Four new inner functions: `bank_connection_since`, `bank_rows_shown`, `outside_earliest`, `outside_not_now`. Each may be run by the installer alone, and none runs with more rights than its caller.
- Two new columns (`outside_fetches.going_since`, `outside_takers.show_function`) and two new reasons for a break.
- No new or wider right for any login, role or everybody. No policy changed.

## Controls and pins

- Three new ones, 20 in all. Each text that is changed stands exactly once in the file, also for the eight older controls that point here.
- The control of must 1 puts the old question back and turns only its own test red. So does the control of must 2. The one for another account turns red where the page would have been kept.
- The added kills belong to tests that lean on the same wall. The control on the company of the rows now turns 13 tests red, because the list then shows other companies' rows; that is its own reason.
- Classified controls 2,712 to 2,715: three more, right. The pin of `company-rule` moved by the two new words of the list, as the record says; I could not count that by reading.
- `source-report-rights` names the source now, and would have been red before.

## Did the cures make something worse?

I found nothing that does harm.
- `poll` now returns before the rounds are over. A program that starts the worker one day has to wait for `settled()` before it closes its database connection. If it does not, the ticket runs out and the page is asked again; nothing is lost.
- Locks: the new key still takes the connection first and then the asking, as the answer does. The order is unchanged.

## Shoulds

1. **Before a first service is connected: the database's own log.** When the database cannot read an answer, it writes the error with a few dozen signs of the answer around the bad place, so some words of a bank line can stand in the server's log. The key cannot, for an answer that holds it is stopped before. Other logins that carry private words have the cure already: `ALTER ROLE north_star_rows_worker SET log_error_verbosity = 'terse'`, with `log_parameter_max_length` and `log_parameter_max_length_on_error` at 0 (0414, after line 22; same lines as in 0047 and 0116). No harm today, since nothing asks. The joiner can add the three lines with the snapshot.
2. **A very long first fetch at a service that slows us down.** If the service says "busy" for less than an hour between pages, the day runs on. A first fetch that honestly needs more than a day is then called endless and begins again, each time. Let the day count only while no new rows come, or while the bookmark stays the same. To be decided with the first adapter.
3. "Ask now" on a paused connection still says that it will be asked. The record says so itself; one refusal more would cure it.

## For the joiner

- All of the first read (BANK-LINK-1-code-1.md) still stands: the numbers, the shared pieces with MAIL-1, no lock right for the new login, `lineId` in the plan of lines.
- Counts are now 20 controls here and 2,715 classified. Add this packet's three to what the other packets bring; do not take the number over.
- A later packet that registers a taker of rows gives five functions or none, and registers its act with `registerRowsTaker`. That call has to run before the list is made, as the import order does now.
- `company-rule` pins and the snapshot are made anew after joining, not merged by hand.
- For the owner nothing is added to the list of the first read, except that the first day of a connection lies at most ten years back, and that a connection whose company is no longer active says so and asks nothing.
