# DOOR-1B: the app's login is held to its live call, then a company can use the door

Status: BUILT (first part of slice 1b: the tie, who connects, keys and calls; closed; accepted at 8002dd73b, `claude/review-DOOR-1B-code`, its four small points taken; joins when BATCH-286 is in main)
CI tier: pull request
Branch `packet/DOOR-1`, on 1a (accepted at 45ea837ca) and on `packet/BATCH-286` 5402467863 (BUILT). Migration `0404_program_door.sql`, one for 1a and this. The read of the design (`claude/review-DOOR-1B-design`) and the rulings of the orchestrator are taken in. Critical: company separation, rights, keys.

## For the owner: all new logins and grants of 1a and 1b, in one table (compared with the database by a test)
Nothing is open: no login has a password, nothing starts either process, and outside a store claimed for the demo no app can be written down or signed. No person and no role you have gains a right. **One right gets narrower:** a connection of any kind is made, signed and turned on again by the owner alone; until now whoever held "manage connections" could.

| New or changed | Who | In plain words |
|---|---|---|
| login `north_star_door`, at most 5 connections, no table | the process that will face the internet | It can do the next two things and nothing else. |
| `connection_call_open` | the same | A right key gives one pass, for one call, for 30 seconds. |
| `connection_call_refused` | the same | Refused calls are counted, so the company sees them. |
| login `north_star_program`, at most 10 connections, a member of nothing | the part that answers | It has the next seven lines and nothing else. In 1a it was a member of the pages' login; that is gone. |
| `connection_pass_take`, `connection_call_principal`, `connection_call_close` | the same | It learns from the database who calls, is asked again at every step, and stops when the app is turned off. |
| it reads the tables of record types | the same | Only while an app's call is running, only that app's company, and only the types you ticked for it. Of a type all your companies share: that one customer's, with its own tick. Of the list of companies: its own. |
| it reads 12 tables about the running design, and the rights, roles and trail rows of that app alone | the same | It must know what the design is and what this app may do. It sees nobody else's rights. |
| it writes one table: the trail row, of the calling app only | the same | It can change no record at all. |
| `program_scope`, `program_type`, `read_tenant_release_artifacts` | the same | Whose call is this; was this type ticked; read the running design, of that customer alone. |
| `trust_json_contains_exposed_classified_value`, and `nsm_unicode_case_fold_v1`, `nsm_search_key_v1` in the schema of the records | the same | Check that a trail row holds no secret; compare words without capitals. They read nothing. |
| `program_app_put` | the pages | The owner writes down an app: its name, who made it, where the data goes. It gets nothing by that. |
| `connection_key_put`, `connection_key_end`, `connection_key_end_all`, `connection_calls_list` | the pages | Only the owner makes a key and ends it, at once also where it was to end later, and sees refused calls. A mailbox takes no such key. |
| `connection_add`, `connection_set_status`, `connection_staff_authority`, `connection_staff_terms`: bodies changed | as before | Only the owner connects, signs and turns on again. Who manages connections can still turn one off, and no longer end it. The owner needs no right "manage connections" beside the seat. The page of the yes says what the app may read. |
| `connection_set_service_principal` is gone | nobody | The account behind a connection is made with it and never changes. |
| `program_app_rights`, `program_apps_read`, `program_key_made`, `program_refusals_read` | the reading half of the pages | The lists "Connected apps" (owner, and who manages connections) and "Refused calls of apps" (owner). |
| `program_reads_table` | the builder of the tables (`north_star_module_materializer`) | New tables get the same rule as those that stand. |
| the tick `shared_read_<type>`, one for each type | a role of an app | An app may read a type that all your companies share, with every field, also those you added. What items cost stays hidden without its own right. Off. |

**If the part that answers is taken over:** while an app of yours is calling, it can read the lists you ticked for that app, of that app's company, also the fields that are hidden from the app; and the lists that all your companies share, where you ticked them. It cannot read a list you never ticked, the ledger, the accounts and rights of your people, or another customer. It can change no record. It can write a trail row of the app that is calling, and note calls. It could hold up the pages until it is stopped.

## RULE ZERO: which blocks make this, and can a company build the same without us?
Two engine sources in ordinary lists, six acts of the step catalog as ordinary buttons, the passkey decision that was there. A company makes the lists in Customize, on its own pages, and leaves out what it does not want. No page is drawn. **Three blocks got wider, for everybody:** an act may answer with something **shown once** (`StepDone.once`: told on that one answer, kept nowhere, never told by a second press); an act may stand above a list over a source (the same lines as in MAIL-1); the buttons of a ready list have the same ID however often it is offered (they were drawn anew each time).

## 1. The tie
- **Why the membership goes.** It gave 517 functions that believe a setting, many with rights that no row rule holds. A tie at the tables cannot reach those. The logged statements of the door's whole test need 16 tables of the platform and 3 functions beside the three of the call. So: closed unless listed.
- **Where it is asked.** `program_scope()` finds the live call by its handle (256 random bits, given once, 60 seconds, for one request, key live, app on) and tells customer, environment, company and account **from the row that the door wrote**. The settings must agree with it, or there is no call. A false setting gives no rows; it never gives another customer's.
- **Every table it may read has one row rule, for this login alone:** `(tenant, environment, company) = (SELECT ... FROM program_scope())`. Written this way PostgreSQL asks it once for each table in a statement. The storage builder writes it on every table of a type, and its check of the stored tables expects it, so a table without it is drift. A company's own row in the list of companies is the only one shown.
- **It cannot be passed.** The login owns nothing, can switch to no other role, and may run no function that reads or writes for another company. `read_tenant_release_artifacts`, the only one with more rights that believed a setting, asks the scope as well.
- **The rule asks for the tick too** (ruling 3): each table's rule names its type, and `program_type()` asks whether a live role of this app in this company holds the read of it, and for a shared type its own mark in the same role. A type not ticked is an empty table. A field hidden from the app stays the gateway's to withhold.
- **Tables that stand** get the rule from the migration, from the designs every customer has (live, past, refused). Without that no company with older tables could change its design again.
- **One rule for each table.** Rules add up, so the test refuses a second one that counts for this login, one for everybody included.
- **It changes its role for nothing** when it reads, and it can take no other.
- **Staff pages:** their rules, rights and plans do not change; the new rule names another login.

**Cost, measured** (sandbox, PostgreSQL 16, 10,000 records of one type and 10,000 of a shared one, median of 31, the tick asked too):

| | pages' login | app's login |
|---|---|---|
| list of 10,000 in one statement | 5.8 ms | 6.6 ms |
| one page of 200 | 1.8 ms | 0.6 ms |
| a page of 200 with four linked types | 3.9 ms | 2.4 ms |
| 10,000 with a link to a shared type | 7.2 ms | 8.2 ms |
| the same table joined and grouped, as a report | 3.7 ms | 3.9 ms |

At most 14% more, under the fifth of the ruling. Asked for each row the report took 3,461 ms. A whole call through both processes with 200 records: 15 to 17 ms.

## 2. No quiet change
- **1b: the login has no right to write a record, with or without a call.** That is the ruling at its strictest, at no cost, and nothing in 1b needs more.
- **Slice 2, with its first act:** a table is opened by a grant and one more row rule, never by taking it off the list. The rule asks, once for each statement, for a row in `connection_acts` that this transaction made for its live call; that row's key points at the trail row and is checked at the end of the transaction. The four additions of the read (the guard's trigger asks the same; the trail row must say SUCCEEDED; the change document names each record; first count what a draft needs) go into the design of slice 2. **Tried and measured:** about 0.9 ms for each act and nothing for each row (10,000 records 425 ms, pages 454).
- After a person's yes the act runs on the pages' login, as that person's decision. This login never runs it.

## 3. A new table or schema is closed by itself
A new table gives this login nothing until somebody grants it. The test reads the catalogue over **every** schema and holds the login to the exact list above: tables, columns, functions, roles, and for each table it reads that its rule asks the scope. A function open to everybody is listed too; one with more rights that writes is red. The guard `program_never_writes` stays as a second net, and the test asks for it in every schema but the one of the record types, where the right to write must be absent.

## 4. What falls away
The lists of rights in about 15 tests go back to what they were before 1a, because this login is no longer in them. The exchanges by login name in 0404 stay; they cost nothing.

## 5. Who connects, keys and calls
- **Connect an app** (list "Connected apps"): name, who made it, where the data goes. Then the passkey on Decisions, whose page says what the app may read by the names of the lists, that whoever has the key reads it all until it is ended, that a shared type shows every field, that a read leaves no trace, and that 2rain does not look after this app.
- **New key:** shown once, with the address of the app. The old key ends now, after a day or after seven. Never more than two count. **End its keys** ends both at once.
- **Turn off:** the owner, or who manages connections; it works in the middle of a call. **Turn on again** and **End:** the owner.
- **Refused calls of apps:** which app, why, how often, when, which list it asked for last. 90 days. No key and no content.
- At most 20 apps for a company, no two with one name.
- Both lists stand on the company's first list by ID, as a page over a source has to stand on one: who manages connections and may not open that one does not see the apps. The owner always does.

## 6. A list tells what the door does not give
The door serves the values that a record holds. What an engine works out (on hand, open amount, days booked), a total and a link are not among them. The answer names each such column in `notGiven`, by the words above it in the company's own list; it never says blank or zero for one.

## 7. What comes next (1c), not in here
`program` as a part of a role in Customize: until then only a test gives an app its ticks, so in the demo an app reads nothing. Before anything opens: ticks given after the yes, or more of them later, need a new yes of the owner that names them, also at "Turn on again". Then reports, each function-backed one asking for the live call and the tick before it is on the list; the kit; the four additions for slice 2.

## Done when
`program-door.test.ts` (23), `program-apps.test.ts` (a company connects an app from lists it made itself, by HTTP, and the app reads through the door with the key from the page), `module-storage-older-tables.test.ts` (2), `connection-core.test.ts` (58), `fixed-assets.test.ts` (25).

## Tests and controls
Another customer's settings, no call, a call that ended, another request, another program's call: no row, on every table of the list, and the same through the reader of the design; nothing that was not ticked. Tables from before the upgrade, then a design with one more field goes live; on the real application every kind of table. The guards of 1a are asked with the old membership given back for a while, so the second net stays proven.
**Controls**, each red and restored. `door-1b-`: tick-asked, design-asks-the-call, no-rule-for-everybody, member-of-nothing, tables-that-stand, reads-only, rule-of-its-company, end-now, owner-turns-on, apps-told-to, refusals-told-to. The 20 of 1a again, three with one kill more.
**Changed by the ruling "the owner alone":** `connection-core.test.ts` asks the owner's seat where it asked "manage connections"; the control `int1a-authority-permission` points at the new body, `-company-required` too; `-authority-tenant` points at `staff_has_role` (0045), where the seat is asked; `-authority-resource` and `-authority-company` are gone with the conditions they broke.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, on the code as it is)
- PostgreSQL, all green: `program-door` 23, `program-apps` 9, `module-storage-older-tables` 2, `connection-core` 58, `standing-authority` 15, `fixed-assets` 25, `application-grants` 4, `current-policy` 2, `releases` 30, `migrations` 10, `module-storage-transition` 25, `module-runtime` 27, `held-session` 6, `read-snapshot` 3, `publish-speed-envelope` 1, `source-lists` 12, `approval-source` 11, `workflow-proposals` 11, `company-query` 10, `staff-open-kinds` 1, `labour-cost` 10. On the state before "who connects": `ledger-journal-core` 41, `ledger-document-post` 24, `ledger-books-by-hand` 50, `signature-slot-consent-floor` 12, `business-calendar` 22, `module-storage-failed-leftovers` 5, `module-storage-retired-generation` 5, `release-approval` 19.
- 216 unit files that name what was touched, and all architecture files, are green but for what needs a real Docker or the matrix lock (`dependency-boundaries` 3, `repository-hygiene` 1, and `test-lock-observability`, which did not end here). Two unit files were put right first and run again: `step-buttons` 77, `source-report-rights` 6.
- Types, eslint, prettier, `regen-shared --check`, `check-schema`, `check-expected-red.sh`: clean.
- Red on the untouched base too: the first test of `tax-catalog`.
- The two lists and the page of the key were looked at in a browser, wide and as a phone.

## Decisions
- The rule names the read of a type by its ID (`…:permission.<type>_read`), as every type of ours and of a company has it. A type without it is an empty table for an app, never an open one.
- The exchanges by login name of 1a stay in 0404; they cost nothing and hold if somebody makes the login a member again.
- Eight tests that list who holds a right went back to what they were before 1a; `application-grants.tsv` and `releases.test.ts` name what this login reads. The offers and the assistant's words of every company name the two new lists, so their pins moved (`company-rule-pins.json`).
- 0404 has to stay the last migration, or whoever adds a table calls `program_guard_tables()`; MAIL-1's two come before it at the join. MAIL-1 renames `connection_staff_terms` as this does: keep both, one around the other.

## Not verified
Full CI. Reports of the engines: a report was measured as a joined and grouped read, not through a function; those come with 1c. The join with MAIL-1, which touches the same decision and the same line of the buttons. A new design going live while the answering process runs; TLS; 10,000 calls a minute beside the pages. The numbers are of a sandbox.
