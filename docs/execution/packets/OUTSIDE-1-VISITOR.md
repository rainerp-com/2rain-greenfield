# OUTSIDE-1-VISITOR — the visitor's login, and the one reader of records behind it

Status: BUILDING
CI tier: pull request

## FOR THE OWNER, one sentence each, checked against migration `0396_outside_visitor.sql`
- New login `north_star_visitor`: it has no password, no table, no group and no special power, at most 6 connections, and no process uses it.
- It may run `outside_records`: at most 24 shown records of one view of an open door for everyone, and where to go on.
- It may run `outside_record`: one such record.
- New role `north_star_outside_reader`: it cannot sign in, owns the one function that reads (`outside_read`), and reads record tables but writes nothing.
- Each record table gets one right to read and one policy for that role: only the tenant and environment the function was given. No row is changed.
- New role `north_star_visitor_sessions`: it cannot sign in, and may end sessions of `north_star_visitor` and of no other login.
- The job `outside_sessions_end`, every 5 seconds beside the staff worker: it ends sessions of that login that are open over 5 minutes, stand in a
  transaction over 10 seconds or work over 5. The clean-up login `north_star_workflow_worker` may run it, and may end no session itself.
- The staff login may run `outside_door_counts`: an owner sees in the preview how many records of each view go out now, or would.
- The identity login may run `outside_door_counted`: the same number beside the terms on Decisions. It is no part of what is signed.
- Taken away: nobody may run PostgreSQL's advisory lock functions just because everybody may. Each login may run only what it needs:
  the staff application (`north_star_runtime`, `north_star_module_runtime`, and through it the two projection writers), the storage login
  (`north_star_module_materializer`), `north_star_identity`, `north_star_activation_verifier`, `north_star_workflow_worker` and the installer.
  Which function each has stands in `test/postgres/lock-rights.txt`.
- No right of a person or of a role in a company changes. No login that was there gets more than it had, but for the three functions named above.
- Still closed: no password, no process, no page, no address; and without the installer's word `outsideDoor` nothing goes out.
- **RULE ZERO.** Which blocks make this, and can a company build the same without us? The blocks "Outside page" and "Show outside" say what is
  shown; the reader names no record type, page or trade. Proved on made-up types.

## What the installer does
Nothing but the ordinary migration, with the staff application stopped as always: each record table is locked for a moment. If it refuses, no
table was changed. After it, the storage check of the worker expects right and policy on every record table.

## What stands
1. The small test the brief asked for first: a function whose owner is no superuser is held by its policy under forced row security (one tenant's
   rows; none without a tenant; refused when row security is switched off). It stands in the test "the reader is held by its own policy".
2. A read asks `outside_out` (state, word, restore number, holder, plan, company), reads, and asks again; the answer and the place where it read
   must be the same as before. Only "read committed" is allowed. What the caller has set on its connection is not looked at and is there again after.
3. A wrong ID, a closed door, another company, the customers' door and a record that is not shown all answer with nothing.
4. A choice, a stage or a kind of field nobody signed is left out; an empty field says that it is empty. An error tells its number, never a value.
5. Lines, linked records, pictures, totals and formulas do not appear; the preview says why, as before.

## Where the design was left, and why
- The reader looks where `outside_plans.reads` says, a new column a trigger fills with the plan. So the function that makes a plan is untouched.
- An amount carries its currency, and the currency is part of its digest: the same number in another currency waits for a new yes. An amount whose
  record does not say its currency is left out.
- The count is for everyone's pages only: there is no reader for customers yet, and it must be the reader's own condition.
- The job looks every 5 seconds, not with each pass of the worker, for a pass can take minutes.
- The functions stand in the schema `platform`, as those of the contact login. Everybody may run three old functions there; they stand in the closed list.
- The state's control needed a case of its own: a door that stops empties its plan too, so the test puts a stopped door beside a full plan.

## Times: 100,000 records of a made-up type, 200 shown
TIMES

## Tests and controls
TESTS

## What the next pieces must know
- **The site's process (slice 6) must write every record ID enciphered:** an imported record's ID is made of its whole row. The functions here give it bare.
- That process gives the restore number too, as contacts do; these two functions do not ask for one yet, only the door's own.
- One read in one transaction, and end it: tables stay locked against a storage change until the transaction ends.
- Piece 4 widens `outside_reads` and `outside_read`; company and tenant must stand in each new condition.
- **DOOR-1 at the join:** `north_star_door` needs no lock function. `north_star_program` has the staff login's eight through its membership and needs
  no grant of its own, but eight lines in `lock-rights.txt`. A new record function there must not count on everybody's rights.
- A later login that takes an advisory lock needs a grant in its migration and a line in that file, else its first lock is refused.

## Not checked
- The full combination run: GitHub's. Whether a copy put back with other tools than `pg_dump` keeps the rights on PostgreSQL's own functions.
- The limits with real visitors, and more than one visitor at once under load.
