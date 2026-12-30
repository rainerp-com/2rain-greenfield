Verdict: REVISE
d12eb2fe3ef4f935b3d6b4f1aabcf8df50ef5f66

Read by git only: the difference 034915e9e1..d12eb2fe3e, its record, the design and its two reads. Nothing was run; what follows from reading alone is said. `M` = `db/migrations/0413_erasing_rules.sql`.

**Nothing here erases, now or by a clock, and it is closed.** RULE ZERO holds. The six musts are in the rule, the list and the closed answers: E2 to E4 will erase by these, and four of the six already give a wrong list or a dead block today. Each has a small cure.

## Musts

**1. A rule on a type without stages stops the whole block at the company's next release.**
- *Place:* M:780-783 (`erasing_narrowed`), 795-798, 837.
- *What happens:* such a rule has no `stages`. Then `jsonb_typeof(signed->'stages') = 'array'` is NULL, and the whole of `waits` becomes NULL when nothing else is wider. Line 796 writes it into `waits boolean NOT NULL` (508). The error undoes the note of the release, in every pass of the worker.
- *Harm:* a company signs "machines, 10 days after the last change". A week later it adds any field anywhere. From then on `erasing_note` is empty: no night runs for any rule, no rule can be written down, and **"Do not erase" is refused for every record** ("still being checked, try again in a minute"), for good. Only the server's log says so.
- *Beside it, the same place:* a type that gets stages after the yes. The rule then takes today's `stages` (766) but has no `stateField`, and `erasing_due` raises `ruleUnreadable` (887). One such rule fails the night of all rules of the company, each minute; `erasing_night` answers "failed" (1187), and no page tells it. A line relation that is gone does the same (914).
- *Cure:* `coalesce(..., false)` around the last part of `waits`; a type that got or lost its stages stops the rule with reason "design"; a rule that cannot be read stops alone and is told, and the others run on.
- *Test:* a live rule on a type without stages, then a release that changes something else: noted, live, `waits` false, a hold can be pressed. The same type gets stages: this rule stops, another one runs its night. (No test today makes a second release while such a rule is live.)

**2. A signed rule never sees a line type that was added later.**
- *Place:* M:767-770 keeps `lines` as signed; the night asks `erasing_members` with them (1128, 1150). `erasing_held` and the preview use today's lines (1015, 1389), so the page and the list contradict each other.
- *Harm:* a rule on jobs is signed. Later the company gives jobs a second kind of line, "Extra work". A bill rests on such a line, or a hire of one runs. The list says that nothing rests on the job and nothing waits, and "would have gone". E2 would erase the words of a job whose hire still runs.
- *Cure:* the lines of the live release, together with the signed ones, are asked for what holds and waits. What goes stays what was signed.
- *Test and control:* sign, add a line type, a booking and a running hire on its lines: `rests` and `waits` say so. Control: the signed lines alone.

**3. A record that posted entries carry as cost object or dimension counts as free.**
- *Place:* M:231, `ledger_dimension_sets` has no "holds" ("the accounts and figures of the books"). Its `members` hold the type and ID of a record (0102:11, 0145:9), and `ledger_lines` only points to the set (`dimension_set_id`). `erasing_rests` (929-936) asks only tables that hold, so it finds nothing.
- *Harm:* a supplier's bill and three journals are booked on job 118 as their cost object. No bill of its own was issued. Preview, list and `erasing_held` say that nothing rests on job 118. The profit page of that job is made from exactly these lines (0184). The design holds what a posting read or shows, and holds the value where nobody can say.
- *Cure:* the table holds "a booking in the books". Then look once more at every table that answers "holds nothing" and carries an ID or a document (I found no second one of this weight; shoulds, 7).
- *Test and control:* a set with the record in it and a posted line on that set: "a booking in the books". Control: the answer taken away.

**4. Where an address lies has no answer, and nothing will notice.**
- *Place:* M:73 answers for `address_geocodes` only `source_digest` as going. `latitude` and `longitude` (0052:35) stand nowhere, because `erasing_wordless` lets every `numeric` pass (444-446).
- *Harm:* the design says that **the whole row** goes, and that a place is asked like a date. E2 builds by this list. After the address of a customer is erased, their house stays on the map to the metre. The test that counts plants words and would not find two numbers. The record says "a column without an answer turns the test red"; for a number it does not.
- *Cure:* both columns are answered "goes", and `precision` with them, or the row is marked as going whole with its record. `numeric` leaves the list of wordless kinds, or each `numeric` column that is no amount, rate or quantity is named. (Twelve columns are `numeric` with few digits; only these two are a place.)
- *Test:* the two columns stand in `LOOKED_AT`; a new `numeric` column in a made-up table is named.

**5. Who may press "Do not erase" in one company reads what is so in others, and of types they may not see.**
- *Place, a:* `erasing_news` (M:1443-1455) asks only whether the person may press somewhere (`c` NULL means any company). Then it gives the type, the number and the event of **every** rule. The page "What is due to go" shows them (`apps/web/src/surface-runtime.ts`, `ERASING_LIST`).
- *Place, b:* for a record all companies share, `erasing_listed` hides only another company's "Do not erase" (1409). `waits` and `rests` go out as they are, and `erasing_rests` and `erasing_waits` ask over the whole tenant.
- *Harm:* a clerk of company West with the tick reads "A new rule for Dismissals holds. 240 records were due", a type of company East that no role of theirs may read. And at a shared customer they read "Waits: a booking or hire runs", which runs in East. The ruling of the first read: another company's reason is "held by another company" and no more; each reader sees only what they may read anyway.
- *Cure:* (a) an event of a rule only to an owner, or to who may press **and** read that type in one of its companies; "many" gives them the number of their own records or none; the names of tables only to owners. (b) For a shared record the reason only where the person belongs to the company it comes from; else "held by another company".
- *Test and control:* a clerk with the tick in one company, a rule for another type and company: nothing told. A shared record with a hire in the other company: "held by another company".

**6. "Do not erase any of them" cannot be taken off again.**
- *Place:* `apps/web/src/erasing-page.ts`, `erasingRecordBody`: the form to take a hold off is left out when `one.type`. The page of the rule has only the press that puts it on. The list says "Take it off" beside each row and leads to a page without that button.
- *Harm:* an owner presses it once for an audit. The page answers "None of them goes until this is taken off", and no page can take it off. All words of that type stay for good, against a signed rule. The database allows it (M:1077-1091); only the page is missing.
- *Cure:* the page of the rule shows the hold on the type with its reason, and a form to take it off, for an owner. Also when no rule is live.
- *Test:* the click test puts one on a type and takes it off.

## Shoulds
1. **The first release after a yes says something untrue.** `erasing_narrowed` always adds `atLeast: 0` and `stages`, the yes stores the rule without them (M:1321). So the first release, whatever it changes, starts all seven days anew, tells "was made narrower" and writes that line outside. Store the same form at the yes.
2. **A hold on a line does nothing.** `erasing_hold` takes a record of a line type; `erasing_on_hold` asks only the record at the top (1154). It is reached by a typed address only, but it answers "Nothing of this record goes". Refuse lines, or ask the members. The same for a hold on a line's whole type. Before E2 this is a must.
3. **Only the first hundred can be held.** The page of the list reads every row of the database (10,000) and shows 100; for a shared record there is no other list, and the page of a record has no button. Turn pages, and give the page of a record the link. Before E2 this is a must: "anybody you allow can stop it there".
4. **The reason of a hold** ("went to court") is shown to everybody who may read the record, by address (1434-1440). Only to who may press, and to owners.
5. **"Look at it" of the clock's brake** opens the list, and the button "I looked" stands only on the page of a rule.
6. **The copy outside.** A last line cut off by a crash blocks it for good, and only the server's log says so. Another folder by `staff erasing-settings` makes "differs" and stops every rule, and each new yes again; the command should ask for the moved file. Two workers at once can read each other's line as "differs" (`there > last`) and stop all rules. While the copy fails the night runs on; for a list that is harmless, for E2 it is not.
7. **Answers to look at again:** `external_id` and `idempotency_key` of `connection_items`, `external_id` of `connection_links`, `import_source_key` of `booking_commitments` (another system's name for a person can be an email address); `schedule_occurrences.outcome` and the like say "whole", but no rule for whole things names them yet; `custody_positions.holder_id` is asked by nobody and goods out by that way do not make a record wait (nothing in the application writes there today).
8. **The second person** reads "2 companies" and their IDs, not their names, and may be an approver who cannot open the page of the rule. Say the names in the terms.
9. `erasing_held` answers for any file ID, not only one of the record it is asked with, and also without the word. Nothing calls it yet; cure it before E2 does.
10. **The record** has no list of what is left to E2, E3 and E4. Add one: login and functions, state and revision, history, "a yes of E1 erases nothing" as a control (E2); whole files and messages with their days, the same version on two records (E3, A6); the order after a restore, a copy that cannot be reached, one company put back (E4).

## The nine questions, in short
1. **Erasing:** two `DELETE`, both on `erasing_list` (703, 1130); no `TRUNCATE`. Every `UPDATE` is on `erasing_*` tables. No login. One clock, `watchErasing`, each minute; one night a day, which writes only the list, the nights and what is told. Closed by the word `eraseRules` in `note_due`, `hold`, `prepare`, terms, `preview`, `shown`, `listed`, `news`, the night and the copy; the block itself waits with the other new kinds. The ordinary ways in are closed.
2. **Design reads:** first read, 2 (holds, stops, all rules still after a restore), 4 (seven nights, brakes) and 6 (two people): there, with tests. 1: question and tick there. 3: there but for must 4. 5: stages, readers at each release there, but for must 1. Second read, 2: fields and types left behind are there and tested. 1: room in the list; the rest is E3. Of the rulings only the one on other companies is not kept (must 5).
3. **The yes:** bound to the digest of all that was written down, design, backup days, restore number and the state of the row; wider waits, narrower holds at once, another field or start stops; one stops, both start; the trigger asks each yes again; an AI employee or robot never signs. A press twice or a lost answer ends in the same row. Counts are those of the draft, and said so.
4. **The list:** a change there and back, a stage left, a hold taken off and a revision nobody knows all begin anew. Days are days of UTC, and a date passes everywhere first. A night missed is one day's delay, more than two wait for an owner. A dispute holds only by "Do not erase"; a record that others only link to is not held, as in the design.
5. **Answers:** every text, list, date and document column of the snapshot has one (402 tables compared). Read by me and right: `changes`, `payload` and `policy_inputs` of the history; `mutation_result` and `input_digest` of receipts; `to_address`, `subject`, `words` of emails; `before_values`; `bytes` and `file_name` of files; `copy` of small pictures; `plan` and `canonical_bytes` of workflows; `frame`, `input`, `produced` and `task_label` of tasks; `terms` and `decision_digest` of proofs; `body` of the inbox and of the work log; `value` of time words; `departures`; `off_reason` of a hold. No own store for search, and no table for chats of the assistant. Wrong: musts 3 and 4.
6. **The copy:** numbers, IDs, moments; no reason and no word. Plain text, readable by the account of the worker; a chain without a key, and the record says so. Missing or shorter than known: every rule stops. A key of the installer is not there to lose.
7. **Rights:** the snapshot and the record agree: 11 functions for the application, 1 for lists, 2, 1 and 4 for verifier, identity and worker, none for others; no table for any login. Counts and reasons: must 5.
8. **RULE ZERO:** any type that is no line; made, changed and taken off in Customize; tests on made-up types.
9. **Speed:** measured with 100,000 records, so 10,000 is no worry; not with full books, where each night and each view of a rule reads every table that holds something. The night of all companies is one transaction.
   **Controls:** 23, each names the sentence of its own test. Missing: musts 1 to 6.

## For the joiner
- **Number:** 0413 is taken on main (0413 to 0415), by batch 291 (to 0419) and by C1 (its own 0413). E1 goes **last**: its first section must answer for every table that is there.
- **New tables and columns without an answer** turn the test red and stop the night: `stock_holds`, `stock_hold_releases` (0416), `workflow_owners` (0418), `outside_sites` and `outside_plans.pages`, `.look` (C1), and the new text, date and `jsonb` columns of 0418. The two `reason` of 0416 can name a person. `record_move_approvals.withdrawn_at` (0419): see that a withdrawn approval no longer waits (956).
- **Readers:** 301 and 302 are taken; batch 291 goes to 308. `ERASING_SURFACE_READER` and `ROLE_HOLDS_OPERATION_READER` get new ones.
- **Functions written again:** `staff_choice_grants` and `staff_part_waits`, by one line put into the text that stands. Batch 291 writes both whole (0416) and changes the second (0419), so E1 must come after; the check at M:1528 stops a wrong order.
- Conflicts by `git merge-tree`: with 291 eighteen files, all lists, pins, snapshot and roles; with C1 twelve, among them `staff-main.ts` and `surface-runtime-seam.ts`. Make the snapshot, the manifest and the pins anew.
