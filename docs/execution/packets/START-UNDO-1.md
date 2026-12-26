# START-UNDO-1 — Undo everything one press made, while nothing has happened with it

Status: BUILDING
CI tier: pending full
Branch `packet/START-UNDO-1` from 610cd3762 (BATCH-274). Critical by content: stock and bookings, rights, company separation; migration 0327 and surface reader 240, both provisional. No permission, role, grant to a person, account, tax rule or dependency. PROOF-2-list row MAKE 11.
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
2. **Untouched** is asked of each record and all its lines, removed ones too: changed or moved by another transaction, clocked, worked on, booked, held, in custody, stock or cost, in the books, on a bill or a draft of one, signed, a paper or file, sent, a customer's link, a message, an approval, another system, a record made from it, a record that names it. `press-undo-tables.test.ts` walks every table that names a record: a new one without an answer fails.
3. **All or nothing, also with two people:** the stock, the button keys and diaries of all records, the company and all rows are held first; then everything is read again and has to be what the person read. Records go before what they name, the pressed one last.
4. **Rights:** the undo takes the right of the press; each call-off its own right, through its ordinary door. Of a record a person may not see they read one sentence, the same whatever stands there. Clocked time, work notes, bookings and bills are named only to who may read them; everything else is one neutral sentence without a record or a number.
5. Only a person on the page: the assistant, API, file or automation is refused in words.
6. A design without such a button keeps its bytes. In the real sign-in it is closed (`staff_member_closed_part`, `staff_part_waits`, `staff-review-kinds.ts`).

## Refused in Customize, in words
A button that makes a record at every press (no tie is stored); one that makes a document of the program itself or a bill; a type with no plain action that calls it off from its first stage; an action whose other steps do more than make records; an action without a way back; a second undo of one press.

## Design read: REVISE at 22208232f, five points, cured
1 which press: claim 1. 2 stored facts: claim 1, `press_made`. 3 missing facts: claim 2, `press_touched`. 4 locks and order: claim 3. 5 what is told: claim 4. Its small points: both closed lists hold the row; a kept cost plan is said below.

## Decisions
- One of the records called off by hand before: said in the list, the others are taken back.
- A change of the pressed record itself (a note) does not stop the undo; a change of a made one does, whoever made it.
- Clocked time that somebody removed (void) no longer counts; the entry of a clock that still runs does.

## Filed
- An action that asks for a value (Cancel with a reason field) cannot call off here; the reason is asked once, by the undo.
- When a call-off's own rule refuses, the page shows that rule's words, not which record it was.
- A cost plan kept by the pressed record's own move stays the baseline after an undo and a new press.
- `press_made` matches the transaction number; after a logical restore of a database those start anew.
- Papers, signatures, messages and stock are not named by their kind, only that something stands there.

@@REST@@
