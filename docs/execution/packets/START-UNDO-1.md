# START-UNDO-1 — Undo everything one press made, while nothing has happened with it

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/START-UNDO-1` from 610cd3762 (BATCH-274). Critical by content: stock and bookings, rights, company separation; migration 0340 and surface reader 247 (0327 and 240 in the lane). No permission, role, grant to a person, account, tax rule or dependency. PROOF-2-list row MAKE 11.
Two trades and more: a workshop (three jobs for the phases of a quote), a hire (the jobs and slips one start makes), a repair shop (a job for each fault).

## Looked first: what exists and is reused
- **What a press made** is stored already: `docgen_raised_records` (0160, 0274), `record_creation_occurrences` (0070, 0075), and the change documents of the same transaction (0098). No new list.
- **A button** (`declareDocumentGeneration`) has the page's Task, a review worked out by the server, a yes bound to what was read, a receipt that answers a second press. The undo is one more thing such a button does (`takeBack`): no new kind of change.
- **Calling off** is each type's own action into a stage its design marks as called off (`isCalledOff`), or Discard of a waiting slip. A record called off makes room by itself (0308): the press works again, numbers are not reused.
- **One commit through ordinary doors** and its locks: `follows.together`, `asPart`, `lockFollows` (RECORD-FOLLOWS-1).

## What a person sees
On the quote, “Undo this start”: a reason, then every record the last press made, by name, and one yes. 2,400.00 + 1,500.00 + 700.00: three jobs, all cancelled; the press works again. Half an hour on one of them: *“Undo this start: something has happened with what this press made, so none of it is taken back. Job “Q2 North” has 0.50 h clocked.”* The history of the quote says “Took back what a press made: started by mistake”.
For an action that moved the record (Start hire), the owner names the action that leads straight back; it is pressed last.

## Claims
1. **Which press:** the last one of that button or action on this record of which something still stands. A button that ran as a step of an action, or followed another change, is not that press: said, and nothing is undone. The same when the press did more than make records, read from what it stored, never from today's design, or when a record of it went to another quote.
2. **Untouched** is asked of each record and all its lines, removed ones too: changed or moved by another transaction, clocked, worked on, booked, held, in custody, stock or cost, in the books, on a bill or a draft of one, signed, a paper or file, sent, a customer's link, a message, an approval, another system, a record made from it, a record that names it. What the press itself made, called off since or not, does not count; what another press made does. `press-undo-tables.test.ts` walks every table that names a record: a new one without an answer fails.
3. **All or nothing, also with two people:** the stock, the button keys and diaries of all records, the company and all rows are held first; then everything is read again and has to be what the person read. Records go before what they name, the pressed one last.
4. **Rights:** the undo takes the right of the press; each call-off its own right, through its ordinary door. Of a record a person may not see they read one sentence, the same whatever stands there. Clocked time, work notes, bookings and bills are named only to who may read them; everything else is one neutral sentence without a record or a number.
5. Only a person on the page: the assistant, API, file or automation is refused in words.
6. A design without such a button keeps its bytes. In the real sign-in it is closed (`staff_member_closed_part`, `staff_part_waits`, `staff-review-kinds.ts`).

## Refused in Customize, in words
A button that makes a record at every press (no tie is stored); one that makes a document of the program itself or a bill; a type with no plain action that calls it off from its first stage; an action whose other steps do more than make records, or that also holds stock; an action without a way back; a second undo of one press.

## Design read: REVISE at 22208232f, five points, cured
1 which press: claim 1. 2 stored facts: claim 1, `press_made`. 3 missing facts: claim 2, `press_touched`. 4 locks and order: claim 3. 5 what is told: claim 4. Its small points: both closed lists hold the row; a kept cost plan is said below.

## Code review: REVISE at 04deecccb, one point, cured; ACCEPT at 4ea77774b
B1, what was called off by hand stopped the undo of the others: a slip counts as over by the call-off the design names for it; `namedBy` and `press_touched` leave out all that the press made. Red first in `start-undo-stock.test.ts`. After the ACCEPT only the written type of `parentOf` (the production build asked for it) and this record changed.

## Decisions
- One of the records called off by hand before: said in the list, the others are taken back; so too a slip discarded or a follower cancelled by hand.
- A change of the pressed record itself (a note) does not stop the undo; a change of a made one does, whoever made it.
- Clocked time that somebody removed (void) no longer counts; the entry of a clock that still runs does.

## Filed
- An action that asks for a value (Cancel with a reason field) cannot call off here; the reason is asked once, by the undo.
- When a call-off's own rule refuses, the page shows that rule's words, not which record it was.
- A cost plan kept by the pressed record's own move stays the baseline after an undo and a new press.
- `press_made` matches the transaction number; after a logical restore of a database those start anew.
- From the code review: a way back that itself releases holds takes stock keys after the rows (at worst a deadlock and a retry); a record of another press that is called off but not archived still stops the undo; one brought back by hand between the second read and the commit stays standing.
- Papers, signatures, messages and stock are not named by their kind, only that something stands there.

## Controls
Seven, each red for its own reason and green again (`START-UNDO-1.expected-red.json`): `undo-own-right`, `undo-hidden-told`, `undo-clock-told` (rights), `undo-other-company`, `undo-read-before-locks`, `undo-touched-ignored`, `undo-other-press-counts` (stock and bookings). Older ones whose text moved point at the new text; run again: `docgen1-grant-reuses-create`, `docgen1-grant-runtime` (its declared message was out of date before this packet: the base gives the same one), `clock-fix-credit-waits-in-sql`, `su-closed-in-sql`. The other thirteen of the closed lists are only validated.

## Gates
- Types, production build, ESLint and Prettier on the changed files, `git diff --check`, `regen-shared --check`: clean. Database picture made again (327 migrations); the full-replay picture has no change.
- PostgreSQL, own: start-undo 11, -people 12, -stock 5, -clicks 3 (Chromium, looked at).
- PostgreSQL, neighbours, before the cure of B1: record-follows 9, -people 5, -steps 5, -doors 5, -billed 1, -posting 1, -clicks 5; docgen-raise 27, docgen-bill 21; many-makers 14, -linked 12; sections-cancelled-again 4, -one-bill 6; staff-open-kinds 1, -open-sets 1, -finished-goods-closed 1; role-choices 12, change-history 8, step-list 8, step-edges 13, linked-step-return 7, merge-owed 6; batch-274-approved-plan 1, -followed-plan 1, -line-leaves 7. None failed.
- Unit and architecture: all 536 files, 7,477 passed, 6 failed, each for this sandbox (it runs as root and has no real Docker): dependency-boundaries 17 to 19, repository-hygiene 9, test-lock-observability 8 and 20. 254 of the files ran before the last cures and were not run again; whatever was red then, or changed since, was.
- 50 records of one press, on a quiet machine: start 1.9 s, review 1.4 s, undo 5.6 s; the limit is 30 s.

## Not verified
- The full run on GitHub; the older controls that are only validated.
- The join: BATCH-275 holds 0327 to 0333 and readers 240 to 244. This migration and reader are numbered anew there, and both closed lists taken from the last text of that branch.

## Test it yourself
1. Customize, the button that starts work from a quote: under “Undo what “Start jobs” on Quote made” press “Review button”. Approve, make it live. (In the real sign-in it stays closed until its review.)
2. A quote with three phases of 2,400.00, 1,500.00 and 700.00: press “Start jobs”. Three jobs.
3. On the quote press “Undo this start”: read the three names, give a reason, confirm. All three are Cancelled, the quote's history says why, and “Start jobs” works again, with new numbers.
4. Start again and clock half an hour on one job. The undo refuses, names that job and its 0.50 h, and all three stay.
5. Start another quote, cancel one job by hand, undo: the list says that one is called off already, and the other two follow.
