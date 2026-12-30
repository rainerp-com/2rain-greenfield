Verdict: REVISE
4f9240bf581cf19ec3cddabe155f22ed3d3ade07

Read by git only; nothing was run. The accepted base 1f70cd21c3 is contained. Three musts, all small and all in this packet's own new code. The walls round the keys, the new login, the ticket and the companies are right, and everything is closed.

Files: `0414` is db/migrations/0414_outside_rows.sql; `work.ts` is packages/postgres-provider/src/outside-rows-work.ts.

## Musts

**1. A line can go in silence when a second connection stands on it (design M1).** 0414:675-684, the question `own` at 682.

When a coming-in of a connection is taken back, the trigger marks every row that stood on its lines as "left by a person". It does not ask whether the coming-in belongs to the same connection as the row.

- How it goes wrong: connection A of an account has ended. Connection B is made for the same account. The service sends a payment of 250.00 again; B finds A's line and rests its row on it, as the design wants. A person now takes back A's coming-in, which is allowed because A has ended (0414:371). B's row becomes "left", in that person's name, though nobody decided anything about B. No line stands, the row does not wait, and no later fetch brings it, because it only looks again when the service says something new. The 250.00 is gone and nothing says so.
- Cure: `own` only where the coming-in's connection is the row's connection. Otherwise the row waits with `gone`, as after a file.
- Test: two connections one after the other on one account, take back the first one's coming-in, then the row waits and is told. The helper `lost()` does not see this today, because it accepts any row that is "left" with a name.

**2. The connection claims days it did not bring (design M2).** 0414:702-713, `bank_rows_write`: `x.whole_first, x.whole_last` as the service said them (kept at 1072).

Rows before the day the person chose are kept as "early" and never become lines (0414:741). The coming-in still claims those days as shown whole. The step that marks rows as no longer shown does cut at the first day (0414:1076); the claim does not.

- How it goes wrong: a file brought the days up to 5 May, and on 5 May a coffee of 4.50. The connection starts on 10 May. The service answers with the month whole from 1 May, so the coming-in claims 1 May onward. Later a file that begins on 5 May holds a second coffee of 4.50. Normally the program asks at such an edge: the same one or another? Here the question is not asked, because a coming-in says it showed 5 May whole (0414:312-319). The second coffee is counted as "already here" and dropped. The connection never brings it either, because for the connection it is early. One real payment is missing.
- Cure: claim from the later of `whole_first` and the connection's first day, and claim nothing when `whole_last` lies before that day.
- Test: a service that shows whole days from before the first day, then the file above; the edge question must come. The stand-in service always starts its whole days on the day it was asked for, so no test meets this.

**3. An answer that the database cannot read is asked for again for ever, and nobody is told.** work.ts:223-257, with the `throw` at 255.

The answer goes to the database as `jsonb`. A zero sign (`\u0000`) or half of a two-part sign in a name, a number or a bookmark makes that conversion fail before `outside_answer` starts. The worker knows only refusals that begin with `outside.contract:`; every other error is written to the log and dropped.

- How it goes wrong: a service sends one payment whose words hold a zero sign. The ticket runs out after ten minutes, the time for the next asking stays in the past, and the same page is asked for again, for ever. No line comes in any more. The list still says "It brings rows", the connection is not marked broken, and the person who made it gets no notice. The order says a broken connection is told once to who made it, and the design says an answer against the contract is broken too.
- Cure: a refusal of the answer by the database for its data (class 22) is handed in as `contract`, `unreadable`, like the other refusals; or the worker checks the text before it hands it in. No text of the error goes to the log, as now.
- Test: a row with a zero sign and one with half a sign: broken after one answer, one notice, nothing kept. `outside_plain` (0414:935) cannot help here, it runs only after the conversion.

## Shoulds

1. **New key while an asking is under way** (0414:1143-1156). The old key's "refused" can arrive after the new key was given. The connection is then broken with no next asking, and "Ask now" says a key is needed, so the person types the new key twice. Take the running ticket away in `outside_key`.
2. **A service that always says "more"** never finishes: forty pages a minute, rows pile up and nothing is called broken. An asking that is not finished after a day should count as broken.
3. **Taking back a file whose lines the connection replaced or brought again** is refused with a pointer to the connection's coming-in, and that one is refused because the connection lives. The person goes in a circle. Say in words that the connection has to be ended first.
4. **A connection paused or stopped through the older function of 0150** still reads "It brings rows" in the list (0414:1230 looks only at the end day). Show it as paused or stopped.
5. **A company that is no longer live** is asked about only when an answer comes, and only for money. It is then asked again every ten minutes, unsaid. Ask in `outside_begin` too and say it.
6. **One very slow service** holds up the next round for all others, because a round waits for every service (work.ts:273). Let each service have its own round.
7. **First day far in the past**: a typed year 1900 makes every reading of the list count each day since then. Set a bound.
8. **RULE ZERO, a tidy-up before a third taker**: the general list `outside_source_rows` joins the bank's table directly (0414:1259), and the act `answerRow` on that general list is the bank's. The register already names the hold, ready and take functions per taker; name the one that shows the row and the act there as well. A source without money works today, so this is no must.
9. **Tests that are missing** (cheap, in the files that exist): the connector worker trying to open a rows key; the serving login trying to read any key; a matched line that is not reconciled; 501 rows and an endless "more"; a second customer; a ticket that ran out; the guard on connections by itself. "Another account" (M4) has a test and no control, "another currency" has both.
10. The record names the right `bank_reconcile` for answering a row. The tick "prepares the month" opens it too, as for the other bank steps. Say so in the record.
11. The design asked to show how many lines would be new before the first ones come in. The record says it is left out; the owner should hear that when the first service is chosen.

## The eight musts of the design read

| No. | In the code | Test | Control |
|---|---|---|---|
| M1 a line that goes sets its row to waiting | trigger 0414:675-697; must 1 is the one way left | yes | yes |
| M2 days only as far as shown whole | kept from the service, not from the first and last row; must 2 is the part before the first day | yes, not that part | yes |
| M3 keys by kind of connection | `connection_key_logins`, `connection_key_login`, narrowed `connection_secret_read`; the transport refuses a connection of another service | yes | yes |
| M4 account and currency compared | 0414:988-990, before anything is kept | yes | currency only |
| M5 the brake at 20 changes | 0414:782-786, over 24 hours and over all askings | yes | yes |
| M6 no way to a live service | no program part registers the worker, no service is in the register, the demo switch binds nothing | yes | no, a test is enough |
| M7 the key at the service is still there after ending | said until a person says it is gone | yes | no |
| M8 two connections for one account at the service | refused inside one customer; account shown by its last four signs, whole on the passkey page | yes | no |

## Checked and found right

1. **Login and keys.** `north_star_rows_worker` may use the schema `platform` and four functions: `outside_due`, `outside_begin`, `outside_answer`, `connection_secret_read`. No table, no writing of keys. It opens only keys of services in the register `outside_services`; the connector worker opens only the others; the serving login opens none. Keys are sealed first of all in the form step, before a receipt, a check or an error can hold them. The field is always drawn empty, a design cannot fill it in ahead, and lists, audit rows, receipts and notices hold no part of it. The log prints only a name and a code. An answer that holds the key in one of five forms is not kept. The serving process reads `NORTH_STAR_ROWS_KEK_FILE` only to seal and to say whether it can; it has no function that gives sealed bytes back. The guard on connections and keys asks for the owner's seat of every login that is not a worker or the installer, so a new login is not let in by being forgotten.
2. **Ticket.** Ten minutes, once, one asking per connection by a unique index. It is looked up in the trusted customer, then the company, account and connection are locked and everything is asked again: status, end, person, right, account. An answer after an end, a pause, a loss of right or a newer asking keeps nothing. No transaction is open during the call.
3. **Functions.** All have a fixed search path; those in `platform` run with the installer's rights and are taken from everybody. For the worker, company and person come from the stored connection; for the pages, from the trusted context with the owner's seat. All six tables have forced row security and no policy. `outside_due` gives IDs and the service's ID, twenty at most, for all customers.
4. **Lines without a press.** Written are only comings-in, bank lines and the tables of this packet. No entry, match, payment or reconciliation. Matched, reconciled and closed lines stay, on the old day as on the new day, and a line from a file is never changed by a connection; two older triggers hold the same as a second wall. The trigger of M1 runs for take back, discard, gone, changed, replaced and standing up again; only must 1 is open.
5. **Bodies said anew.** All eight bank functions and the two passkey functions were compared line by line with 0150, 0199, 0412 and 0413. Only the described additions are there. No question, right, lock or refusal is lost. A file cannot send the new tie `lineId`. The rights of `bank_source_lines`, which was dropped and made again, are back.
6. **Contract of an adapter.** Only reading calls. 500 rows and 500 numbers a page, forty pages a go, bookmark 2,000 signs, words 500. Amounts and quantities only as decimal text. The bookmark goes back only as a query value, and no address from an answer is ever followed. More than one day ahead waits. Control and direction signs are taken out and words are escaped when shown. Only must 3 is open.
7. **Closed.** No adapter ships, no program part starts the worker, no transport is bound by a setting or the demo switch, the register of services is empty, and the passkey's facts exist only in the demo store, so the real sign-in cannot switch one on. The page says that no service can be connected here yet.
8. **Lock order.** Company, account, connection, asking, rows, in every function that takes more than one. Ending, a new key and beginning take the connection alone. No circle with matching, reconciling, taking back or closing. The closing day is read without a lock; a line that slips past in that moment books nothing.
9. **Rule zero.** Rows, days, bookmark, key, ticket and brake know no bank. A meter source with quantities works in a test through the same functions. No service, bank or country is named. See should 8.
10. **Controls.** The 17 new ones each remove one wall and name the refusal or figure that then changes. The one on the owner's seat turns red through the second wall, which its reason says. The eight older controls point at the newer bodies.
11. **Texts.** No names of people, other products or private projects, and no present weak spot described.

## For the joiner

- **Number.** The main branch already has 0408 to 0412 of its own. This stack's 0403 to 0414 move together. The number of this file stands in its 17 controls and in eight older ones that were pointed at it. BANK-MATCH-1 slice 2 and BANK-RULES-1 each have a 0414 of their own too.
- **Locks (main's 0409, part 8).** The only lock call of this slice is `pg_advisory_xact_lock(bigint)`, through `bank_account_lock`, always inside functions that run with the installer's rights. The new login therefore needs no lock right and no line in test/postgres/lock-rights.txt; the test there would turn red if one were given. Part 9: it uses no temporary table, large object or other taken function, so nothing is needed.
- **Names.** Main has functions and tables that begin with `outside_` for visitors. I found no equal name. The loop at 0414:1262 takes the right of everybody away from all functions with that beginning, which is what main wants as well, and leaves named rights alone.
- **MAIL-1.** It makes the same things under the same names: `connection_key_logins`, `connection_key_login`, `connection_kind_guard` with the trigger `kind_guard`, `connection_secret_read`, and it renames `connection_staff_authority` and `connection_staff_terms` to the same `..._general`. Joined as they are, the second migration stops. Make one of each:
  - one list of kinds and logins, with the mail server's row and the rows of `outside_services`;
  - one guard, where every login that is no worker and not the installer needs the owner's seat, the signer is read from the proof (MAIL-1's part), and a worker touches only its own kind;
  - one `connection_secret_read` that spares every login of that list the older guard and still compares the kind;
  - one wrapper round the two passkey functions that asks both kinds, over one general body, plus MAIL-1's own `connection_consume`;
  - one secret field, one sealing step and one kind parameter on the passkey page. Each process keeps its own key file.
  - Afterwards run both packets' key tests and controls together, with each worker trying the other's key.
- **DOOR-1** replaces `connection_staff_authority` as a whole and asks for the owner on every kind. That is compatible with this packet, but the facts function must keep the question who filled the connection in. Its own look into `connection_key_logins()` keeps working if the list keeps its name and column.
- **BANK-RULES-1** must not book lines that came by a connection by itself before the company ticks it. It makes `bank_lines_matched_stay` and `bank_line_bound` anew; this packet leans on both. Any later body of `bank_lines_plan` must keep `lineId`.
- **Counts and lists**: tables with a customer 408, classified columns 2,712, the snapshot, the shard lists and every list of logins get the new one. Regenerate after renumbering instead of joining by hand.

## For the owner

**One login**
- `north_star_rows_worker`: a separate sign-in for the program that fetches rows; it can read no table, and nothing uses it yet.

**What that login may run**
- `outside_due`: tells which connections are due, as numbers only.
- `outside_begin`: begins one asking and gives a ticket that works once, for ten minutes.
- `outside_answer`: takes in the answer for that ticket and checks everything again.
- `connection_secret_read` (exists, now narrower): opens a sealed key, for each worker only keys of its own kind.

**What the staff pages may run, each only for the owner**
- `outside_put`: keeps a new connection with its sealed key, still switched off.
- `outside_key`: puts a new sealed key in place of the old one.
- `outside_end`: ends a connection and destroys our key.
- `outside_key_gone`: notes that a person deleted the key at the service as well.
- `outside_ask_now`: asks the service now instead of later.
- `outside_review`: shows what a person is about to agree to.

**What the lists may read**
- `outside_source_feeds`: the connections of a company and how each is doing.
- `outside_source_rows`: the rows that came and what became of each.
- `bank_source_lines` (exists): one more column, whether a line came by a connection.

**Six tables and a column**
- `outside_services`: the services that can be connected; empty.
- `outside_takers`: which part of the program takes which kind of row.
- `outside_feeds`: one row per connection, with its account, first day and state; never the key.
- `outside_fetches`: each asking, when and with what end.
- `outside_rows`: every row a service sent, as it is now.
- `outside_row_versions`: how each row was before it changed.
- `bank_imports.connection_id`: which connection a coming-in of bank lines is from.

**Rights**
- No role gets a new right. Connecting, a new key and ending need the owner's seat, which is of the whole customer and not of one company.
- Answering a waiting row needs the existing right to reconcile the bank, or the existing tick "prepares the month".
- Two guards stand on tables: one keeps other people and logins away from such connections and keys, one makes a row wait again when its bank line goes.
- `NORTH_STAR_ROWS_KEK_FILE`: a key file of its own for sealing these keys, separate from the other key files.
