Verdict: ACCEPT
9ad58de98c001426c3a55223676186809c43bd80

Read once with git reads only: `git diff 7464f6b603 9ad58de98c`, and the places it rests on. No test, control or type check was run by this reader; test results below are the record's own.

## Blocking
None.

## Small (none holds the merge)
1. **What everybody may do still lets this login fill the disk.** `test/postgres/outside-visitor-rights.txt` lists it honestly: `database TEMPORARY`, `lo_create`, `lo_from_bytea`, `lo_put`, `lowrite`. The login has no password today, so nobody can use it. Locks were taken from everybody for the same reason (one stolen login must not stop a company); these belong with them. **Before the login gets a password:** take TEMPORARY on the database and the large-object functions that write from everybody, and set `temp_file_limit` on the role (a login cannot raise that one itself). The product code outside migrations makes no temporary table and no large object. The two functions that make a temporary table (`0063:125`, `0066:134`) run with the installer's rights, so they go on.
2. **An unknown number can take the owner's page away.** `surface-runtime.ts:19553` and `staff-identity.ts:646` await the count without a catch. Example: a storage change holds the machines' table and the count fails. The preview with the "Close now" button then shows an error, and on Decisions the terms do not show. A press on Close has already worked by then, for it runs before the count. Cure: a count that fails is left out. No company has the word yet, so nobody meets it today.
3. **A quantity gives the unit's internal ID to the visitor.** `canonical-model/src/outside-door.ts`, `unitOf`: `type.baseUnit` becomes its ID, and `outside_reads` passes it on as `unit`. A visitor would read a name of ours and not "hour". Put the unit's label there before a page shows it; this changes the digest, so do it before the first real yes.
4. **`outside_door_counted` does not ask whose door it is.** The identity process reads the terms first, for the person signed in (`staff-identity.ts`, `reviewInWords`), so no person sees another's count. It is a rule of that process, not of the database, as the migration says.

## For the owner: every new login, role, function and changed right
| What | In plain words |
|---|---|
| login `north_star_visitor` | For people outside. No password, no program uses it. At most 6 connections. It can run the two questions below. Like every login it can also do what PostgreSQL allows everybody (Small 1). |
| `outside_records`, `outside_record` | One page of at most 24 shown records, or one record, of an open door for everyone. Only what an owner signed. |
| role `north_star_outside_reader` | Cannot sign in. Owns the one function that reads (`outside_read`). May read record tables, only of the tenant it is given; may write nothing. |
| each record table | One more right to read and one rule, both for that role. No row is changed. Tables made later get the same. |
| role `north_star_visitor_sessions` | Cannot sign in. May end sessions of the visitor's login, and of no other. |
| `outside_sessions_end` | Ends visitors' sessions that stand too long. The clean-up login of the worker may run it, every 5 seconds. |
| `outside_door_counts` | The staff login: shows an owner how many records go out, or would. |
| `outside_door_counted` | The identity login: the same number beside what an owner signs. Not part of what is signed. |
| `outside_plans.reads` | A new column: where the reader looks, made from what was signed. |
| lock functions of PostgreSQL | Taken from everybody. Given back to: the staff application's two logins and its two posting roles, the storage login, the identity login, the worker's verifier, the clean-up login and the installer. Each only the ones it uses. |
| rights of people and roles in a company | Unchanged. |

## Answers in order
**1. The login.** Its only product functions that do anything are the two. It has USAGE on `platform` and not on `north_star_internal` or `north_star_module`; it is in no group and no table is granted to it. Three older functions that everybody may run (`customization_patch_refs_valid` and two triggers) run with the caller's rights, so they reach no table for it.
- PostgreSQL's own lists tell it names of tables, roles and functions, function texts and estimated numbers of rows. The design says so and rests nothing on it. Record tables have hashed names. The product's messages between processes have an empty text.
- It may change its own time limits. What holds is 6 connections and the job. In another database of the same server it has only what everybody has there.
- New right by accident: the closed list compares what the login can really do, by whatever way it came, and has a control.

**2. The reader's owner.** The policy is not the only thing: tenant, environment and company stand in the condition as well (`0396:111-114`). All three come from the door's row, never from the caller; what the caller sets on its connection is emptied by the function's own SET. A record kind without a company is shared by the whole tenant, and a view of it is shown by the doors of all its companies; that is what such a kind means, and a test says it.
- Row security is forced on record tables, the owner is no superuser and does not own them. Nothing in the storage step makes a rule for everybody. A table made tomorrow gets right and rule in the same step that makes it.
- No view or inheritance is in the path; partitions are read through their parent, whose rule holds. Names are quoted with `%I`, words with `%L`, values are parameters.
- Errors go out as a number only. A guessed door, a closed one, another company and a hidden record all give nothing. Time can tell a door that exists from one that does not; door IDs are random, and that tells no record.

**3. Before and after.** Door, word, holder, plan and design are asked before the read and again after it, each with a fresh look; other isolation levels are refused. A door closed or a design that shows less during the read gives nothing. An archived record or one that lost its yes is judged at the one moment the statement reads; a change after that shows at the next read. What is already on its way cannot be called back; nothing can. Doors for customers never answer, so a customer whose access ended cannot arise yet. The restore number is not asked by these two; the record names it for the later piece.

**4. The locks.** I listed every call in packages, apps and scripts, and each of the 81 functions in the schema snapshot that takes one.
- 23 of the 81 run as the caller. None is given to a login: 20 are called by the installer itself or by its functions, and three are triggers on tables only the installer's functions write.
- Direct calls: staff application (drafting included), storage, identity (which also makes contacts' challenges), verifier (approval, go-live), daily run and workflow worker each have what they call. The contact, card, scanner, connector, approval issuer, receipt and analysis logins make no direct call; their functions run as the installer. Migrations, go-live publishing and the demo's start run as the installer.
- I found no call that is put together from pieces. `pg_dump` takes none, and it carries changed rights of PostgreSQL's own functions into the copy.
- **Minutes of the upgrade:** all waiting migrations are one transaction. Taking away and giving back become true at the same moment. Each record table is held until the commit, so staff would wait; with the application stopped, as the record says, nobody does. If it refuses, everything is as before. An old worker left running would refuse to put a change live, because it finds a rule it does not know, until it is restarted.
- **Rented database:** nothing new is asked. Earlier migrations already need a full superuser (`0011:81` event trigger, `0047:23-25` log settings), so an installation that stands has one. An installer that lost that power since then is refused at the start, with nothing changed. On a database whose owner may not change PostgreSQL's own functions, the REVOKE would only warn; the test of rights, not the migration, would show it.
- **Worth it?** Yes: a lock's name is made from known text, so any stolen login could hold up posting or a go-live. PostgreSQL cannot deny one login what everybody has, so there is no smaller way in the database. It costs one line for each later login that locks.

**5. The storage step.** Migration and storage step make the same name, rule and right. The exact comparison expects them on every record table and not on the table beside a table of facts; the migration leaves out that same table and partitions. I looked for another kind of table there and found none, so a standing installation is not refused. Two small questions to the catalogue for each table; the migration adds one rule and one right for each. Both are inside the step's transaction, and a second try finds what is there. The stored digest of the catalogue is recorded, not compared with a later one.

**6. Sessions.** The condition names the login, and the owner of the function is a member of that login only, without the right to become it or pass it on. Only `north_star_workflow_worker` may run it. It runs on its own clock and connection, one look at a time; a failure is reported once and stops nothing. The worker holds at most one connection more.

**7. Closed.** Nothing opens. The login's name stands in no program code, only in the migration and tests; no address, page or setting was added. `outside_out` still gives nothing without the installer's word `outsideDoor`, which is stored for no company by this change. What does change at the merge: the locks, the reader's right on tables, and one question every 5 seconds.

**8. Rule zero and tests.** Kept: reader, plan and count know views, fields and stages by their IDs, and no type, page or trade. No older test is weakened: the lists of functions got longer, the robot test got one case more. 15 new controls; each original stands exactly once in its file. The count is right: 2,655 classified and 45 by hand are the 2,685 of the door plus 15.

## For the join
- **Numbers.** `0395` and `0396` are both taken on `packet/BATCH-286` (`0395_line_kind_from_account`, `0396_approval_by_lines`, up to `0403_record_codes`). The runner compares names in order, so door and visitor go **after everything that is on main by then**, door first, visitor straight after it or later. Change the file paths in both evidence files (two of this record's controls change the door's migration).
- DOOR-1 and MAIL-1 both have a `0403`, and AI-BASE-1 has its own `0398` and `0399`: each takes the next free number when it lands.
- **BATCH-286 (8362754479):** no grant and no line. Its new direct lock (`approval-lines-read.ts`) is one the staff application has; the locks in its migrations are in functions.
- **DOOR-1 (45ea837ca0):**
  - `north_star_door`: none. Its one lock is inside a function of the installer.
  - `north_star_program`: no grant, but **eight lines** in `lock-rights.txt`, the same as `north_star_runtime`, through its membership.
  - If DOOR-1 lands first, the **door's and the visitor's migrations must end with** `SELECT north_star_internal.program_guard_tables();`. The door makes new tables, and `program-door.test.ts` is red without it. If DOOR-1 lands last, its own call covers them.
- **MAIL-1 (29176c7deb):** `north_star_mail_worker` needs none; no lock is taken by it or in its two migrations.
- **AI-BASE-1 (6448090dd9):** no new login; it uses `north_star_workflow_worker`. Its two migrations lock rows, not advisory locks. A later part that takes one other than `pg_try_advisory_xact_lock(bigint)` on that login needs a grant and a line.
- **Any login on any branch** that calls a lock directly: grant in its own migration if it lands after the visitor, in the visitor's if before; and a line in the file. The test shows a login too many; only that login's own test shows one too few. So run each new login's own test on the joined tree.
- **Made again on the joined tree:** schema snapshot, picture of a fresh installation, the lists in `ci.yml`, the count of controls, `refusal-words.ts`.
- One full run on the joined tree is worth its cost: rights and locks touch every posting.

## Not read
- The 86 test files of the record's lock run, one by one. Browser tests. The record's speed numbers. The large pictures were searched, not read line by line.
- The other branches beyond their migrations' locks, logins and rights, and their direct lock calls.
- How a real installation's server is set up (passwords, `pg_hba`), and copies made with other tools than `pg_dump`.
