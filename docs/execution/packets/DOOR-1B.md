# DOOR-1B: the app's login is held to its live call, then a company can use the door

Status: DESIGN of the first part, for its read. Branch `packet/DOOR-1`, on 1a (accepted at 45ea837ca). Critical: company separation, rights.
CI tier: pull request

## For the owner: what changes in logins and grants
Nothing opens. The part that answers apps **loses** its membership in the pages' login and gets a short list of its own.

| Changed | In plain words |
|---|---|
| `north_star_program` is a member of nothing | It no longer holds one right of the pages. It has only the lines below. |
| it reads the tables of record types | Only while an app's call is running, and only that app's company. Of a type all your companies share: that one customer's. Never the closed periods. |
| it reads 12 tables about the running design, and the rights, roles and trail rows of that app alone | It must know what the design is and what this app may do. It sees nobody else's rights and no people. |
| it writes one table: the trail row, of the calling app only | It can change no record at all. |
| it runs 3 functions more: `program_scope`, `read_tenant_release_artifacts`, `trust_json_contains_exposed_classified_value` | Whose call is this; read the running design; check that a trail row holds no secret. The second is held to the call too. |

**If the part that answers is taken over:** it can read the records of the companies whose apps are calling at that moment, with the types those customers share between their companies, and the designs it still has in memory. It can change no record. It sees no other customer, no people and no books, and it can write one kind of row: a trail row of an app that is calling.

## 1. The tie
- **Why the membership goes.** It gave 517 functions that believe a setting, many with rights that no row rule holds. A tie at the tables cannot reach those. The logged statements of the door's whole test need 16 tables of the platform and 3 functions beside the three of the call. So: closed unless listed.
- **Where it is asked.** `program_scope()` finds the live call by its handle (256 random bits, given once, 60 seconds, for one request, key live, app on) and tells customer, environment, company and account **from the row that the door wrote**. The settings must agree with it, or there is no call. A false setting gives no rows; it never gives another customer's.
- **Every table it may read has one row rule, for this login alone:** `(tenant, environment, company) = (SELECT ... FROM program_scope())`. Written this way PostgreSQL asks it once for each table in a statement. The storage builder writes it on every table of a type, and its check of the stored tables expects it, so a table without it is drift. A company's own row in the list of companies is the only one shown.
- **It cannot be passed.** The login owns nothing, can switch to no other role, and may run no function that reads or writes for another company. `read_tenant_release_artifacts`, the only one with more rights that believed a setting, asks the scope as well.
- **The rule for shared types stays in the gateway:** the tick is not asked by the database. A process that is taken over reads that customer's shared types without a tick. Said above.
- **Staff pages:** their rules, rights and plans do not change; the new rule names another login.

**Cost, measured** (sandbox, PostgreSQL 16, 10,002 records of one type):

| | pages' login | app's login, asked once | asked for each row |
|---|---|---|---|
| list of 10,000 in one statement | 5.6 ms | 5.8 ms | 7.0 ms |
| one page of 200 | 1.7 ms | 0.5 ms | 2.9 ms |
| a report: the same table joined and grouped | 3.6 ms | 3.8 ms | **3,461 ms** |

A whole call through both processes stays 12 to 14 ms (1a: 11).

## 2. No quiet change
- **1b: the login has no right to write a record, with or without a call.** That is the ruling at its strictest, at no cost, and nothing in 1b needs more.
- **Slice 2, with its first act:** a table is opened by a grant and one more row rule, never by taking it off the list. The rule asks, once for each statement, for a row in `connection_acts` that this transaction made for its live call. That row's key points at the trail row and is checked at the end of the transaction: no trail row, no change. The guard of 1a holds the trail row to the calling app. Books, stock and approvals get no such rule.
- **Tried:** without an act the write is refused at once; with an act and no trail row the end of the transaction is refused. **Cost, measured:** about 0.9 ms for each act and nothing for each row: 1 record 1.6 ms (pages 0.75), 1,000 records 44 ms (47), 10,000 records 425 ms (454). Reading pays nothing.
- After a person's yes the act runs on the pages' login, as that person's decision. This login never runs it.

## 3. A new table or schema is closed by itself
A new table gives this login nothing until somebody grants it. The test reads the catalogue over **every** schema and holds the login to the exact list above: tables, columns, functions, roles, and for each table it reads that its rule asks the scope. A function open to everybody is listed too; one with more rights that writes is red. The guard `program_never_writes` stays as a second net, and the test asks for it in every schema but the one of the record types, where the right to write must be absent.

## 4. What falls away
The lists of rights in about 15 tests go back to what they were before 1a, because this login is no longer in them. The exchanges by login name in 0403 stay; they cost nothing.

## 5. The rest of 1b, as the accepted design has it (sections 2 and 9 of `DOOR-1.md`)
`program` in a role; the owner's yes, whose sentences say that a shared type shows every field, also those you added, and that what an app read leaves no trace; change-over of keys (two keys for at most 7 days); every list, then reports (a report that reads through a function gets that function only when the function is held to the scope, each in the table above); refused calls as a source for a list; the kit.

## Tests and controls
Another customer's settings, another company's, no call, a call that ended, a stolen handle with other settings: no row, on every table of the list. The builder's table without its rule: drift. Controls: the rule without its company; the scope without the call's end; the reader of the design without the scope; a right to write a record.

## Not verified
A database that holds tables of an older release gets the rule when its design next goes live; until then an app is refused there. Reports through functions are not measured. The numbers are of a sandbox.
