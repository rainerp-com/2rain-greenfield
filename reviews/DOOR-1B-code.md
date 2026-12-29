Verdict: ACCEPT
8002dd73b8911c377d3ac43986883b86268c1ae8

Security read of the code of DOOR-1B: its own work since 1a (45ea837ca0), without what the merge of BATCH-286 brought. By reading only: migration 0404 whole, the acts, the lists, the answering process, the table builder, the stored schema (compared with 5402467863), tests and controls. Nothing was run by me; full CI has not run on this head.

## 1. The tie holds
- The login that answers is a member of nothing, owns nothing and can take no other role. In the stored schema it holds: reading 16 platform tables, writing one (the trail row), 7 functions there, two that compare words, and reading the tables of record types.
- Each table it reads has exactly one rule that counts for it. No rule for everybody applies. A test refuses a second rule, and the check before a go-live refuses one on a record table.
- Each rule takes customer, company and account from the row of the live call, not from settings. A setting can only take rows away: a false customer, no handle, an ended handle, another request, or the call of another customer's app gives no row on any table.
- The rule of a record type also asks the tick, in one live role, in the company of the call. A shared type asks for its own mark in the same role. Without a tick the table is empty, so names, lines, counts and totals of a linked type have nothing to show.
- Functions with more rights that it may run: the three of the call, the two that ask whose call it is, and the reader of the design, which now asks the call too. No view is open to it. The functions open to everybody are triggers or read nothing.
- The question is asked again in every statement and by the clock, so a prepared statement or a setting left on a connection carries nothing over. A key ended or an app turned off in mid-page: the page is not sent.
- It has no right to write a record at all. The trail row must be the calling app's, in its company, with a live call. The guard on the platform's tables stays as a second net and is still proven.
- Refusals use one answer for not ticked, not there and another company's.

## 2. Old tables, new tables, a new schema (B1 cured)
- One function writes the rule, for the builder and for tables that stand. The migration takes the types from every design a customer has: live, past or refused.
- Tests: a store without the rules is refused at the check, gets them, and goes live with one more field; on the real application every kind of table gets the very rule the builder writes.
- A table that is in no design, and the extra tables behind a type, get no right: closed. The list of rights is read over every schema, so a new one is closed or red.

## 3. Who connects
- Only the owner's seat makes, signs and turns on again, for every kind of connection, asked in the database.
- Before the yes the owner reads the app, its maker, where the data goes, which lists it reads (shared ones marked), that whoever has the key reads it all, that a read leaves no trace, and that 2rain does not look after it. The yes is bound to a digest of these facts and is refused if they changed.
- The key: 256 random bits, only its hash is stored. It stands on one answer, in no address, with no-store; a second press does not show it. I found no place that logs it.
- "End now" works for a key with an end date; never more than two keys count.

## 4. Who gained or lost
- Whoever manages connections loses making, signing and turning on again. The pages' login loses the function that could set any account behind a connection. Rules and rights of staff on records are unchanged, so staff pages pay nothing.
- One gain in form: the owner's seat now connects without also holding "manage connections".

## 5. Cost
At most 14% more (10,000 records 5.8 to 6.6 ms; with a shared link 7.2 to 8.2 ms), under the fifth allowed. Pages of 200 are faster. The report measured is a joined and grouped read, not an engine's; the record says so.

## 6. The owner's table
It agrees with the stored schema, is plain, and its sentence on a takeover is true, with the narrowing by ticks. Three lines to add (small points 1 and 2).

## 7. RULE ZERO
Kept. Two sources for ordinary lists, six acts in the step catalog, the passkey page that was there, and "shown once" as a block for everybody. Nothing names a trade, a company or a page.

## Small points, none blocks
1. The database lets a manager of connections also END one for good (`connection_may_turn` refuses only 'active'), while the record says the owner ends. That was so before and the page asks the owner. Allow 'paused' only, or say it in the table.
2. Add to the owner's table: `connection_set_service_principal` is gone; the owner's seat no longer needs "manage connections" to connect.
3. Add one test: ticks changed between reading and the yes, and the yes is refused. The code does it; no test of this packet shows it.
4. The comment above `program_never_writes` still says that the login inherits rights.

## Conditions for what comes next
- 1c, before anything opens: today an app is signed while the page says "Nothing yet". Ticks given after the yes, or more ticks later, need a new yes of the owner that names them, also at "Turn on again".
- 1c: each report run by a function must ask for the live call and the tick before it is put on the list.
- Join with MAIL-1: 0404 stays last, or every new table is guarded at the end of its migration; both wrappers of `connection_staff_terms` must stay, one around the other. Look at that body again after the join.
- Slice 2: the four additions stand; no right to write a record before them.
