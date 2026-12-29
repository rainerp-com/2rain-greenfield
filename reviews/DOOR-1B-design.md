Verdict: REVISE
eb7611bed1ac788f972ac69faba5f72043001209

Read by git only: DOOR-1B.md, DOOR-1.md and the code under them. Nothing was run; the costs are the lane's figures. M = module-storage-materializer.ts.

The shape is right, and better than a tie on every table: take the membership away and give a short list. Nothing is drawn anew. Two points block: one step is missing, one sentence for the owner is not so. With the cures of B1 and B2 taken as written here, building may start without another read of the design; the read of the code checks them.

## Blocking
**B1. A company that already has tables could not change its design any more.**
- Said: a database with an older release "gets the rule when its design next goes live".
- In the code: the builder writes rules and rights only where it makes a table (`createManagedTable`, from a `createTable` step). The plan has such a step only for a type that is new (compiler storage.ts:2446). The check before going live compares the rules of all tables, the old ones too, and stops at each that is missing (M:4600, M:6728).
- Example: Quillon Yard adds the field "Bay". No old table gets the new rule, the check finds it missing everywhere, and going live is refused, as is every later change. The staff did nothing wrong, and no app is connected.
- Cure: the migration itself puts the rule and the right to read on every table that stands in `north_star_module` (0104 does that for a trigger), written word for word as the builder writes it; the closed periods stay out. The builder does it for new tables. The right to use the schema joins the check's list of rights (M:4078), or every check is red.
- Test: tables made before the migration; then a design with one more field goes live, and an app reads an old type.

**B2. "No people and no books" is not so for the owner.**
- The rights and accounts of people and the ledger are closed. But a company's own lists of workers and contacts, its invoices, bills, payments, prices and costs are record types. A taken-over process reads those of the calling app's company, also types never ticked and fields hidden from the app. The table also says it writes one table; through its three functions it notes its call and what it refused as well.
- Cure, these words: "**If the part that answers is taken over:** while an app of yours is calling, it can read all records of that app's company, also lists you never ticked and what is hidden from the app: customers, workers you keep as records, invoices, prices, costs. The same for types that all your companies share. It cannot read the ledger, the accounts and rights of your people, or another customer. It can change no record. It can write a trail row of the app that is calling, and note calls. It could hold up the pages until it is stopped."
- The last sentence: any login may take the waiting locks of the database, which staff changes use too. That was so in 1a; I had not said it.

## 1. The tie: holds, and I found no road round it
- **False settings:** the scope starts from the handle, so a setting can only take rows away. `program_scope` must look up by handle and request alone and compare the settings after.
- **Functions:** without the membership no function with more rights is left but those on the list. Of the 16 open to everybody only one has more rights, and it is a trigger. No table is open to everybody.
- **Arguments:** `connection_call_principal` takes a customer, but the handle must fit it. The reader of the design must ask the scope only when this login asks, or the staff pages stop.
- **Kept plans, pooled connections, two calls:** the question is asked anew at each run; a connection has one handle at a time; another call's handle with these settings is no call. Settings end with the transaction.
- **Ended in the middle:** a statement that has begun goes on, the next gets nothing, and 1a does not send the page. A transaction prepared for later holds nothing here: the only write is the trail row.
- **Other rules on the same table.** Rules add up: one for everybody that believes a setting would open the table again. 35 such rules stand in `platform` (time, work log, papers sent), none on a table an app reads now. Make the new rule a restrictive one beside a plain one, or let the test refuse any other rule that applies to this login.
- **Worth doing, not a condition:** the builder knows the type of each table. Let the rule also ask, once for each statement, whether the app's role reads that type, and for a shared one its tick. Then a taken-over process reads only what was ticked, and the sentence in B2 becomes much shorter. Measure it.

## 2. No quiet change
- **1b: true.** No right to write a record at all, and no function that does.
- **Slice 2: right idea, four things to add before it is built.** (a) A row rule does not hold for functions with more rights, and followers and events are written by those; meanwhile `program_never_writes` refuses them on every table of the platform. So that trigger must ask the same question, "has this transaction an act of its live call", for the tables opened. (b) The act must point at a trail row that says SUCCEEDED; else a change can stand on a row that says "refused". (c) The change document must name each record changed, or the owner is told that a taken-over process could describe its change wrongly. (d) Count first, from the logged statements of an ordinary draft, which tables and functions it needs, as was done here for reading.
- The trail row cannot be taken away later: no right to delete, and the check at the end also sees a step back to a savepoint.
- A table made tomorrow is closed by itself. Good.

## 3. Cost
Believable, and the right place: asked once for each table in a statement. Per row (3.5 seconds for a report) is rightly refused. Staff pages pay nothing: their rules do not change, and rules for another login are not in their plans. Still to measure in the code: a list with links and a shared type, and a real report.

## 4. Later acts: none is closed for good
Orders as drafts: slice 2. Stock kept for an order, bills, bookings: asked for, and after a yes done on the pages' login. A company's own workflow may also do it, on the worker's login. Files: a grant of their own. The price is a longer list for each act, which is what we want.

## 5. The rest of 1b: too short to build from; add before each part
- **The key's end.** `connection_key_end` ends only a key without an end date (0403). In a change-over the old key has one, so a stolen old key could not be ended for up to 7 days. "End now" must work for both. DOOR-1.md says 30 days, here 7: keep 7 and correct the other.
- **Every list.** Many lists show something that is not on the list of rights (open amount, stock, days booked). Such a list must say which column the door does not give. Never blank, never zero, not "failed". The same for a report.
- **The yes** keeps what DOOR-1.md section 2 lists (reads, who made it, where data goes, "2rain does not look after this app"), and adds: whoever has the key reads all that is ticked until you end it; a shared type with every field; a read leaves no trace.
- **Who connects:** the owner alone, as ruled; that row and the two changed bodies are missing in the owner's table. Consider that whoever manages connections may switch one off: off harms nobody, and the owner may be asleep.
- **What a person sees:** say which general blocks show the apps, their keys (made, last used, ends), the refused calls, and a new key once. If no block can show a thing once, that block comes first (rule zero).

## 6. Other
- Reading today switches to `north_star_module_runtime` (module-runtime-interpreter.ts:28658, 28710). For this login the switch must go, with a test that it cannot switch to any role.
- `runtime-logins.ts`, DOOR-1.md section 1 and the table of 1a still say "member". The owner gets one table at the end, not two that differ.

## Tests and controls it should have
As the real login, on **every** table of its list: false customer, false company, no handle, handle ended, key ended, app off, another call's handle: no row. The same through the reader of the design. The catalogue over all schemas: tables, columns, functions, roles, and no second rule that applies. Any switch of role refused. Every write to a record type refused. Tables older than the migration (B1). Staff lists equal before and after. "End now" on a key in change-over. A list with a closed column names it. Two apps of two customers at once on one pool.
Controls, each red: the rule without its company; the scope without the call's end; the scope that believes the setting; the reader of the design without the scope; a right to write a record; a rule for everybody on a table it reads; the migration without the old tables; "end now" that skips a key with a date.
