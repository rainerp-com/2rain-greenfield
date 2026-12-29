Verdict: REVISE
04997dfca775982073058293d56906f208c1b449

Read by git only, against base d1387751165ec16ef169d16d72f1dc469210a96a. Nothing was run; that a control is red is the lane's word, what each control breaks was read. The branch then moved to b960703c3938de02f6030c462261921ab576956f, a merge with no difference in files. The three points from the read of MAIL-1 were not pushed yet.
M = db/migrations, PG = packages/postgres-provider/src. "The database picture" is db/schema.snapshot.json, which holds every function as installed.

The build is good. The pass, the call, the front, the trail and the rights of an app hold. One thing blocks: the owner is told twice about the new login what is not so. One line of SQL makes the first true; the second needs a sentence.

## Blocking

**B1. The answering login can post in the books, in a person's name, without an approval. The owner's table says it cannot.**
- Said: DOOR-1A.md:16, "It may start the functions that post, and they refuse it: each needs an approval, which it can neither write nor spend."
- In the code: `platform.fixed_asset_depreciate`, `fixed_asset_reverse_depreciation` and `fixed_asset_dispose` (M/0191), and `fixed_asset_run_post` (M/0206), may be run by `north_star_runtime`, so also by its member. They ask one thing, `ledger_may`: does the person named in the transaction's setting hold the right. No approval, no trail row, so neither new guard is met. `platform.posting_rule_step` asks for no person's right at all, only for a record moved in the same transaction, which this login can do.
- Example: the answering process is taken over. It names Ines Marlow, who may dispose of assets, and disposes of a forklift with proceeds of 0.00. The books show a loss of 18,400.00, "disposed by Ines Marlow". Nothing in the trail says otherwise.
- Smallest cure: 0403_program_door.sql:387-388, put `platform.ledger_entries`, `platform.fixed_assets` and `platform.fixed_asset_depreciations` into the list of tables that get `program_never_decides`. The trigger looks at the login, so it also holds inside a function with more rights. An app books nothing in any planned slice ("books nothing", DOOR-1.md section 3), so nothing is lost. All posting functions write `ledger_entries`, so this closes every way into the ledger, also one that is made later.
- Test: as the answering login, with a person who holds the right, dispose of an asset: refused; on the pages' login the same call is not refused by this guard. One control on the list of tables.

**B2. "What remains" leaves out the other customers and most of the settings.**
- Said: DOOR-1A.md, under the table, and DOOR-1.md:167: it can read "this customer's other companies" and change some settings "(`connection_add`, `connection_set_status`)".
- In the code: the customer is a setting of the transaction as well (`trusted_tenant_id` reads `north_star.tenant_id`), and every row policy compares with that. The login may set any. So once taken over it reaches every customer kept in the same database, not one. The pages' login can do the same (ADR-0081 accepts that for the application), but the owner is asked about a process that answers programs. This was already so in the design; I should have said it there.
- The two functions named are examples of many. From the database picture, others that ask only the named person's right, without a trail row: `document_tolerance_put`, `address_configure`, `publish_record_template`, `retire_record_template`, `turn_document_link`, `connection_secret_put`, `webhook_subscription_put`.
- Cure now: the sentences below. No code for 1a, which is closed. Before anything opens (1b), one more: let the database tie the login to the customer of its live call, or give each customer's door its own database. Put it on the list of 1b.

## Small (take along, none blocks)
1. **Logs.** `north_star_runtime` has `log_parameter_max_length = 0` (M/0213), but settings of a login do not pass to its members. Give `north_star_door` and `north_star_program` the same two lines, or a slow statement can write a pass, a handle or a key's hash into the server's log. The key itself is never sent to the database.
2. **`connection_key_put` and mail.** Refuse a connection whose kind belongs to another login. Already on the lane's list.
3. **A shared type shows all its fields.** A person's tick shows a closed list of fields and hides what the company added itself, "which could hold a bank account" (role-choices.ts:13). The app's tick shows every field; only standard costs are still withheld. That is how an ordinary read works and it was designed so, but the owner's yes in 1b must say "with every field, also the ones you added", or use the same closed list.
4. **0403 exchanges text in functions and passes over in silence what it does not find** (line 113). The test catches it. One count at the end of the block, else an error, is safer when migrations change order at the join.
5. **What an app read leaves no trace.** The rows of calls are used again after a minute, and only the time of last use stays. For a stolen key the owner sees that it was used, not what was read. Say it in the yes of 1b; the header of 0403 ("what a program did stands in the trail") is true of refusals and acts.
6. The control for "closing a page only looks" is missing: put 'write' back at request-context.ts:1023. The test "left on" would go red.

## The owner's table, corrected
Only what changes; the other lines agree with the migration.

| New | In plain words |
|---|---|
| membership of `north_star_program` in `north_star_runtime` | It works with the rights of the application, under its own name. It can sign, approve and post nothing: an approval it can neither give nor use, and the books refuse it by name. (True only with B1 cured.) |
| the tick `shared_read`, for one type | An app may read a type that all your companies share, with every field of it, also those you added. What items cost stays hidden without its own right. Off. |

What remains if the part that answers is taken over: it can read, and change without a trail row, the records of every customer kept in the same database, as the pages' own login could. It can also change settings in the name of a person who may change them: connections, addresses, tolerances, paper templates, links on papers, where notices go. It cannot leave a trail row, a yes, an approval, a right or a posting in anybody's name, and it cannot make a key.

## What I looked for and found
1. **The five changes.** All in the code. Login by inheritance and one shared constant (runtime-logins.ts; every check of the login in PG uses it). Close asks 'read' for a program (request-context.ts:1019-1024). Nobody is a person in their own name on that login (0403:50-56). The table is compared with the database for logins, functions and membership, but not for what it says in words: hence B1. The shared tick counts for a program only, for reading, both in one live role, in its own company (current-policy.ts:731-787). Controls exist for 3 and 5; the list test runs on the real login for 1; for 2 see Small 6.
2. **0403 line by line.** Every new function has a fixed search_path and is taken from PUBLIC; the inner ones may be run by nobody. The three new tables have row security, forced, and no login holds a right on them. Bodies: `standing_never_a_person` keeps the robot check and adds the app; `is_not_a_person` only refuses more. Twelve functions that refused only an AI employee now also refuse robots, workflows and apps; all twelve are run by the database's owner or from inside such a function, so no login lacks a right it now needs. Two scope checks gained the new name. No protection is lost for people, AI employees or other workers. A trigger on about 56 tables costs others one comparison.
3. **The login.** Guards that name a login, over the whole base: 0033 and 0073 (now know it), 0214 (refuses it), 0150 (only the worker passes). None on this base asks it nothing. Trail rows, change documents, approvals, memberships, roles and rights refuse it by name, also inside functions with more rights. The owner's seat, keys, answers in the list and stopping a run are refused. Handing over units needs a trail row in the person's name, so it is refused at the end of the transaction. Its reach into posting: B1. Customers and settings: B2. A role reset comes back to itself; a switch to `north_star_runtime` changes nothing, since every guard asks the login and not the role.
4. **The pass and the call.** One update takes it, so of two takers one wins; it commits before any work. 30 and 60 seconds, bound to method, path and bytes, for the right address only. Off or an ended key stops the next step; a write holds the connection's row and off waits for it; the check after waiting reads anew. A long page is asked again at its end and not sent. A killed process leaves its call counted until its minute ends, no more. A taken-over front can use keys that pass by and count false refusals, nothing else.
5. **The front.** 8 KB of headers, 256 KB of body counted while it comes, 5 and 15 seconds, 200 connections; one source can fill those, which the design says. One exact path, one method. Unknown address, wrong key and switched off give the same words; 429 only after a right key. The key is written nowhere; errors say nothing. **Nothing starts:** only tests import the two files; there is no command, port, setting or page for them. A store that is running gets two logins without a password and more refusals, nothing that listens.
6. **Who it was.** An app's row is SERVICE, API, itself, its company, its live call, and no person in any of the five places. No other row can name an app. An account that is an app is refused in every column that names a person.
7. **The tick, hidden fields, own records.** A type owned by one company is refused by its storage when no company is named, whatever is ticked. An app's own-records-only role finds only its own. Refusals: not ticked, not there and not a list read alike.
8. **RULE ZERO.** Holds. One general way to any list of the design; no type, app or trade is named; nothing is drawn.
9. **Tests.** Not weakened. The lists of rights hold the new login to exactly the rights of the pages' login. INT-1a lost one kill because its function is gone. The old "wall" test leaves out the new functions and says where they are attacked instead.

## For the join
- **Four migrations are called 0403**: this one, record codes (BATCH-286), mailboxes (MAIL-1), workflow clock (START-1). The loop at line 387 reaches only tables that have the person trigger when it runs. If this one goes first, `mailboxes`, `document_email_events`, `agent_runs`, `agent_task_lists` and `agent_limits` each need `program_never_decides` too. The test "guarded" goes red until they have it. Best: this one last.
- None of the packets read makes again a function that 0403 exchanges.
- **MAIL-1** (334315abb and 688cbaf4d): the guard on keys asks `session_user = 'north_star_runtime'` and lets the answering login through. It must turn round, as agreed. Both change INT-1a.expected-red.json: keep both.
- **AI-BASE-1** (eaf4534ef): `agent_caller` and two others name `north_star_runtime` and refuse everybody else. Right for this login.
- **START-1** (081a916aa) asks `is_not_a_person` for who may start: good. It also changes module-runtime-interpreter.ts, serving-gateways.ts and two tests of this packet.
- **The door for outside people**: its test that an app is no owner there is owed, as the lane's brief says. It is not in the record; write it there.
- Any packet that still uses `agentDelegationOf` or `standingAuthorityOf` stops compiling; that is intended.

## Not read
Nothing was run: no test, control or speed. The CI file and snapshot were read only where used above; the 21 listed SQL functions by their reasons, not each body. The packets of the join: only names of files, migrations and login checks. TLS, a proxy before the front (every caller would then be one source) and the server's rules for logins without a password belong to 1b.
