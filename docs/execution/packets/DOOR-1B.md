# DOOR-1B: the app's login is held to its live call, then a company can use the door

Status: BUILDING. The design is read (`claude/review-DOOR-1B-design`): its two cures and the rulings of the orchestrator are taken in below. Branch `packet/DOOR-1`, on 1a (accepted at 45ea837ca). Critical: company separation, rights.
CI tier: pull request

## For the owner: what changes in logins and grants
Nothing opens. The part that answers apps **loses** its membership in the pages' login and gets a short list of its own.

| Changed | In plain words |
|---|---|
| `north_star_program` is a member of nothing | It no longer holds one right of the pages. It has only the lines below. |
| it reads the tables of record types | Only while an app's call is running, only that app's company, and only the types you ticked for it. Of a type all your companies share: that one customer's, with its own tick. Of the list of companies: its own. |
| it reads 12 tables about the running design, and the rights, roles and trail rows of that app alone | It must know what the design is and what this app may do. It sees nobody else's rights. |
| it writes one table: the trail row, of the calling app only. Through the three functions of its call it notes that call and what it refused | It can change no record at all. |
| it runs 4 functions more: `program_scope`, `program_type`, `read_tenant_release_artifacts`, `trust_json_contains_exposed_classified_value` | Whose call is this; was this type ticked; read the running design; check that a trail row holds no secret. The third is held to the call too. |
| the tick for shared types is one for each type: `shared_read_<type>` | In 1a one role could hold it for one type only. |
| `connection_key_put` takes a day until which the old key works, at most 7 days | An app can change its key without standing still. Never more than two keys count, and each can be ended at once. |
| `program_reads_table`, run by the builder of the tables (`north_star_module_materializer`) | New tables get the same rule as those that stand. |

**If the part that answers is taken over:** while an app of yours is calling, it can read the lists you ticked for that app, of that app's company, also the fields that are hidden from the app; and the lists that all your companies share, where you ticked them. It cannot read a list you never ticked, the ledger, the accounts and rights of your people, or another customer. It can change no record. It can write a trail row of the app that is calling, and note calls. It could hold up the pages until it is stopped.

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

## 5. The rest of 1b, as the accepted design has it (sections 2 and 9 of `DOOR-1.md`)
`program` in a role; the owner's yes, whose sentences say that a shared type shows every field, also those you added, and that what an app read leaves no trace; change-over of keys (the old one works beside the new until a day the owner sets, at most 7 days; never more than two; both can be ended at once); every list, then reports (a report that reads through a function gets that function only when the function is held to the scope, each in the table above); refused calls as a source for a list; the kit.

## Tests and controls
`program-door.test.ts`: another customer's settings, no call, a call that ended, another request, another program's call: no row, on every table of the list, and the same through the reader of the design; nothing that was not ticked. `module-storage-older-tables.test.ts`: tables from before the upgrade, then a design with one more field goes live. `fixed-assets.test.ts` and the guards of 1a are asked with and without the old membership, so the second net stays proven.
Controls, `door-1b-`: tick-asked, design-asks-the-call, no-rule-for-everybody, member-of-nothing, tables-that-stand, reads-only, rule-of-its-company, end-now.

## Not verified
Reports through functions are not measured; they come with the reports. The numbers are of a sandbox.
