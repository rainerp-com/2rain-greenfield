Verdict: ACCEPT
45ea837ca091be0a7e8e158da0b8b98ca6a1d7ba

Read by git only: the difference 04997dfca7..45ea837ca0 and the database picture (db/schema.snapshot.json) at its end. Nothing was run; green and red are the lane's word, what each test and control does was read.

Both blocking points are cured. Nothing below stops the packet. The owner's sentence should be the one in the table here.

## B1, the login writes three tables and no other: true
- **How it is held.** 383 tables in `platform` and `north_star_internal`; 380 carry `program_never_writes`, switched on, all with the same text. Bare are exactly `trust_action_invocations`, `connection_calls`, `connection_refusals`. The last two give no login any right; only the functions of the call write them. The first keeps its guard: an app, its live call, its company, no person.
- **A function with more rights is stopped too.** The trigger asks `session_user`, which neither such a function nor a switch of role changes. It fires once for each statement, also for an insert that turns into an update and for one that meets no row. The login owns nothing, so it cannot switch it off.
- **All functions, not five.** I went over all 517 it may run (the record says 516) with a search of my own: none reaches another table of the platform. Those that write a company's records as well (`card_prepare`, `card_recover`, `credit_limit_begin`, `ledger_apply_document_post`; the test adds two through what they call) write a guarded table too, so the whole step is undone.
- **Can something new slip past?** A new table: no, the test asks the catalogue, not a list. A new function: no, the tables hold it whatever its text. The reading of texts in `definer-writes.ts` misses names without a schema, but it is only the second net. One gap for later: a table in a NEW schema. Small 1.
- **Stock.** Stock movements stand among the company's records, outside the 383. Writing one moves a counter in `north_star_internal`, so it is refused as well. Read, not tested.

## Does it break what an app must do later? No, but slice 2 has work
Reading needs no other table. In slice 2 even a plain draft writes the change document, events, outbox, receipts of the operation, notes of creation and, by triggers, starts of workflows. Until these are opened it is refused by name and nothing half is left. That is a planned step.
- **For slice 2:** do not simply take a table off the list. Many functions write those tables in the name a setting gives. Let such a table accept this login only when the same transaction holds the app's own trail row, and test it.
- The books, stock and approvals stay on the list. An app asks, and what a person says yes to must run on another login than this one. Files get their own read.

## B2, what remains: now true, with three words to add
Every customer in the same database is named, and that no setting can be changed is now so. To add: it reads more than records; a record's stage is part of the record; it can write a trail row of the app that is calling. All three are in the table below.

## Guards that ask for a login by name: whole
My search finds the same 20 functions, and two more that only compare the owner of a temporary table (`communication_admission_table`, `lock_discussion_notice`): no guard on a login. Row policies, triggers and checks: none but the two for the stock writers, which are explained. In TypeScript the check of the login goes through the shared constant; the two places in `release-activation-service.ts` treat it as the pages' login.

## The small ones: done
Log settings for both logins, compared with the pages' login. `connection_key_put` refuses a kind whose keys another login opens; name and column fit MAIL-1 as it stands, in either order. 0403 stops when a text is not found. The control for closing a page is there. The sentences for the yes and the test owed with the outside people's door are in the record.

## People, workers, installer: nothing weaker
The trigger has its condition on the login, so for all others it is one comparison. Installing, restoring and the workers run under other names. The old narrower guard is replaced by one that covers its tables and all others. Three older controls now switch their check off in place; they still break the same check.

## Red without the cure
Five controls, each with the right reason by reading: the books, every table, no yes, the key of another kind, closing a page. The books are tried on a real asset, with a person who holds the right, and the pages' login does the same step after each refusal. No control, but red by their own comparison: the log settings and the list of 20.

## Small, none blocks
1. Add to the test: outside the two schemas this login, and the roles it may switch to, may write only in `north_star_module`.
2. Join: BATCH-286, MAIL-1, AI-BASE-1, ASK-PERSON-1 and START-1 do not call `program_guard_tables()`. Put this migration last, or call it once more after them; the test is red until then. Number 0403 is taken five times.
3. As ruled, before anything opens (1b, first part): the database ties the login to the customer and company of its live call.

## The owner's table
Nothing is open: no login has a password, nothing starts either process, no page makes a key. No person and no role you have gains a right.

| New | In plain words |
|---|---|
| login `north_star_door` (at most 5 connections) | The process that will face the internet. It can do the next two things and nothing else. |
| `connection_call_open` | A right key gives one pass, for one call, for 30 seconds. |
| `connection_call_refused` | Refused calls are counted, so the company sees them. |
| login `north_star_program` (at most 10 connections), member of the pages' login | The part that answers apps, under a name of its own. It reads what the pages can read. Of the platform's own tables it writes three: its call, what it refused, its trail row. It can sign, approve and post nothing and change no setting. |
| `connection_pass_take`, `connection_call_principal`, `connection_call_close` | It learns from the database who calls, is asked again at every step, and stops at the next step when the app is switched off. |
| `connection_key_put`, `connection_key_end`, `connection_calls_list` | Only the owner makes and ends a key and sees refused calls. A mailbox takes no such key. |
| the tick `shared_read`, for one type | An app may read a type that all your companies share, with every field, also those you added. What items cost stays hidden without its own right. Off. |

**If the part that answers is taken over:** it can read all that the pages can read, of every customer kept in the same database: records, books, people. It can change records without a trail row, also the stage a record shows, such as "Approved"; the approval itself would be missing. It cannot leave a trail row, a yes, an approval, a right, a posting or a setting in a person's name, and it cannot make a key. At most it can write a trail row of the app that is calling at that moment. Before anything opens, the database will hold it to that one customer and company.
