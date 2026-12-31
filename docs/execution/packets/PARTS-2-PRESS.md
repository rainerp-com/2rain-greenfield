# PARTS-2-PRESS: every way of saving asks for the part

Example: Tidewater Kites stops lending. From that second nobody can lend a kite there, not by the button, a file, a workflow, their own program, or a button on another page that lends one along the way. "Take back" goes on.
Harbour Kites, the other company, lends as before. In a company that never had lending, a press says: This belongs to “Lending”, which this company does not have.
Two people in the same second: whoever saves first is let through and the ending waits; whoever comes after it reads: “Lending” is ending: nothing new begins. What is open can still be finished.
For you nothing changes today: no part is set up so. What opens: nothing.
With sixteen people saving almost without a pause the ending did not get its turn; with half a second between two presses it had it at once. ROWS has the cure (below).
You have to decide nothing.

Status: CODE FINAL
CI tier: pull request
Base `packet/BATCH-304` cdc865f746, with `packet/PARTS-2-ROWS` merged at f6fffaa193. RUN = run here, PostgreSQL 16, Node 22.22.2.
**RULE ZERO.** Which blocks make this? None is added. The gateway and the register of the engines say what is done, whatever writes asks; no engine, page or compiler step names a part, type or trade. A company meets it on its own types: the proof is a made-up "Kite loan".

## How a press asks
- `part-press.ts`: the two ways in (`semantic-operation-gateway.ts`, `stepEngines`) say the act and its companies (`duringAct`). A move of goods has two companies: the part has to be there in both.
- `part-ask.ts` asks behind the fence (`write-fence.ts`, the kernel's too), where a record is moved (`record-state-move.ts`: a step of another button), where one is made (`record-creation-occurrences.ts`: line fill, buttons, followers), where a step writes a booking, and **once more before each transaction of a request commits** (`request-context.ts`). So a writer that shares nothing (`stock_hold_set`) is asked without a change of it.
- Migration `0499_part_press.sql` (the join numbers it): `part_press` shares the version's row, THEN reads. At the end it does not wait in a queue, for it holds rows by then. `program_act_open` asks by itself. No table, role or permission; `part_press` and `part_acts` may be run by the logins of pages, engines and a program, the last only while its call is live.
- An older picture (REPEATABLE READ) fails and is done again once; else "press again". The first answer of a key stands. What an act in `finishes` makes may be made.
- Buttons: `previewTaskEligibility` and the engines' `may` ask too, once a request and company. `mayByRight` is the right alone: for the page of a file and for a proposal, where something is also taken back or declined.
- **Boxes and fillers (slice 6):** their place is `part-press.ts`; nothing is built.

## The closed list, `part-doors.ts`
My count, from the picture of the database (a function that writes, or calls one that does): the logins of pages and programs may run 748, 310 write, 84 of these share the row (30 themselves). Over all logins 456 names: 127 in a transaction that asks, 1 in SQL, 34 no act, 265 of no part, 29 nobody asks (people outside, the clock).
Of 198 entries of the step catalogue 117 are asked everywhere. 81 are not, each with why: 20 are steps (name their operation), 14 answer for an act behind a row, 3 the clock does too, 44 rest on an operation that can be sent without the button. **`registerEnginePart` refuses a width for a part with one of these, or that does anything by the clock.** `part-doors.test.ts` reads picture, migrations, catalogue and code.

## For the brothers
- **ROWS: `part_alone` waits longer than its two seconds.** `lock_timeout` begins again for each press it waits for, and PostgreSQL lets newcomers share past it. RUN: over 40 s. Words: "bound the whole wait, and tell busy". My tests give it a `statement_timeout`.
- ROWS: the module role has no USAGE on schema `platform`, so its grants on `parts_of` and `part_state` reach nothing; mine stand in `north_star_internal`.
- **STATEMENT (slice 5):** `acts` in `partsAway` needs each act's kind AND the operations that are its alone. Then the 44 can be opened one by one. I added `width` and `finishes` to `EnginePart`, the check, and one import: few lines, in one place.
- READS: `engine-source-reads.ts` and `surface-runtime.ts` are untouched.

## Run
- Mine, all green: `part-press` (gateway channels, step, button, follower, both races, older picture, same key, go-live and a step back), `-stock`, `-program`, `-file`, `-workflow`, `-crowd` (another customer in the same database has the part).
- **Many at once, 16 people:** 500 ms between presses: the ending had it in 18 ms, a press took 70 ms. 200 and 50 ms (about 45 presses a second): not in three tries of 2.5 s; had it when they slowed down. Nothing was ever saved after it.
- **Nothing changes today:** a press and a list send the same 40 statements each, same digest, as on the base; 100 times each, twice: press 21 to 26 ms before, 19 to 25 after; list 17 to 21, 16 to 19. Once any part has a width, a press of no part sends 3 to 9 more, about 3 ms.
- Neighbours, green: 26 PostgreSQL files (posting, custody, fence, bookings, linked steps, imports, workflows, programs, holds, ticks, verification, rows).
- Controls, each red for its own reason: the 8 of `PARTS-2-PRESS.expected-red.json`, and 2 older ones that quote moved lines (DOOR-1, CODE-FLOW-1).
@@GATES@@

## NOT CHECKED
A real model of the assistant and a company's own code (both come in by the gateway: READ). Goods between two companies with a part in one (READ). Acts by item: asked for the company. A program of an older version beside a newer one with a width: it asks nothing but in `program_act_open`. A phone.
