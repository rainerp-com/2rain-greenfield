Verdict: REVISE
47295ee8780e6322880ee4a5fec935041607835b

Read with git only; nothing was run. RULE ZERO holds: closing is one user of a general block, no engine learns of a list, a company that did not add it closes as today. The close itself is right: its function runs first and unchanged, the lists are asked after it, in the same transaction, behind the company's row. Four things must change.

## Musts

**1. "The one door of accepted writes" is not the only one.** `executeIdempotentAcceptedMutation` has the close, papers, settling and records. These presses do not pass it:
- every stock press (receive, ship, count, return): `inventory-posting-service.ts` keeps its own evidence and receipt (about 3779);
- bookings: `booking-capability-executor.ts` 992 and 1109; clocks: `time-clock.ts` 362 and 951; the work log: `work-log.ts` 198;
- a customer who answers by link: SQL moves the record (0127, 0203, 0205). It never meets the state writer. A move with conditions is refused for that use when the design is compiled (`documents.ts` 435); a `readyBefore` stands elsewhere, so nothing refuses it. The online card moves papers in SQL too (0117).

*Case:* "Ship" waits for "Not checked yet". One open row, and the goods leave without a word.
**Cure.** Ask at each of these doors. Until a door asks, its presses are not offered, and the customer's answer by link refuses a move that has a check, in the compiler and in the edge function. A test lists every place that keeps a receipt or moves a stage in SQL, each with "asks" or "not offered"; a new one fails it.

**2. A list that shows only the last days passes with old rows in it.** Some sources reach back a number of days (`reaches`): papers 400, time 92, approvals 92. *Case:* a check "Never sent". A paper of 1,000.00 from 14 months ago is not in the list, so the list is empty and the month closes. The list on the screen says how far back it goes; the check says nothing.
**Cure.** A check asks such a source without that limit, up to its row limit, or the source is not offered. "Read whole" is said of each way a source leaves rows out: `reaches`, a part withheld, `untold` (rows a person may act on but not see), `elsewhere`, a period. The first control ("the fact passes what may not be read") gets a sister for each.

**3. Going past does not get through the close as written.** `readyPast` is "part of the yes: input". But `ledger_apply_books_close` refuses any argument but its four and any other key, and the grant must equal the input exactly. So a close with a reason ends in `ledger.invalidOperation`; if it is taken out on the way, the grant no longer covers it. Other engines have closed lists of arguments too.
**Cure.** One place, before any engine: `readyPast` is taken out of the input, stays in what the yes is given to and in the key of the form (same key, other reason: refused), and is handed to `askReadyBefore` alone. The kept row names the press's invocation, and a check at commit wants that invocation to have succeeded in this very transaction. Say how a press without a grant shows this.

**4. A check cannot say "of this record".** It is a list and a tab, always the whole company. *Case:* "Finish" of a job waits for "Open tasks". Job 12 has none, job 15 has three: job 12 cannot finish. On any press of a record the block then only works while nobody else has work, and "any move of any type" is not met.
**Cure.** A check says **which rows**: all of the company (the close), or those that name this record by a chosen link column. The parts are there: `narrowedBy` and "only by" of `engine-sources.ts`. A link the source cannot be narrowed by is not offered. One of the made-up types in the proofs has two records, one with open rows.

## Shoulds
1. **The company's row is held for up to a minute** (12 checks of 5 seconds). No paper can be posted meanwhile. Ask once before the lock, which ends most refusals without holding anybody up, and give all checks after the lock 5 seconds together. If the 12 checks cannot be made in that, refuse.
2. **What is told beside a row:** title, `who` and `due` have rights of their own. A person who may not read "who" gets the row without it, not a refusal and not the name.
3. **What is kept or passed on:** the refusal names rows for the person who pressed. The log of a workflow, a failed press or the assistant keeps the check and the number only for those who may read the list. The same for "how many were open" in "Gone past": the right to the press is not the right to the list.
4. **The fingerprint** goes over each row and its version (`EngineRowRef.version`), not only which rows. Else a bill grows from 100.00 to 10,000.00 between the yes and the press.
5. **Never offered:** a change of the design, roles and rights, sign-in. Otherwise a check without "may be gone past" on that press can never be taken off. One sentence and one test.
6. **The wall:** say it is for `close` rows of the ledger's boundary only, with a small table of boundary and press. A row with a boundary nobody has named refuses, so LOCK-PARTS-1 has to add its own.
7. **Say the level of the transaction:** the press runs at READ COMMITTED by default, and the whole answer rests on a fresh look after the lock. Name it with `atIsolation` and test it with two connections.
8. **Reopen:** a check on it is allowed but a poor idea. If it cannot be gone past, the way out is Customize. Say so to the approver.

## What was asked
- **A bill posted at that moment:** in or refused, right. The one who posts holds the company's row shared; the close waits, then reads anew. What takes no such row (a draft, a bank line brought in, a match taken back) counts if it was there when the list was read; afterwards it is as today.
- **What cannot be known:** too large, too slow, gone, not readable: all refuse, none can be gone past, and the sentence does not tell even whether the list is empty. Only must 2 slips through.
- **Going past:** only where the check allows it, by a signed-in person with the right to the press, kept in the same transaction and for ever. Right, with must 3.
- **What closing refuses today** stays, first and in the same words.
- **The design changes between review and press:** the press holds the release it was read under and refuses on another. Tabs are part of the design, so they are held too.
- **Two people:** right, with should 4.
- **100,000 rows:** counting is realistic under a second. The sources for papers and bank lines stop at 20,000 rows, those beside the books at 1,000, so there it refuses instead; right, and to be said in the record.
- **LOCK-PARTS-1:** good. Nothing of the close is edited, and it calls `askReadyBefore` with press, company and day (should 6).
- **CURRENCY-1:** no clash. Its month's end is a refusal inside `ledger_close_findings`, which runs first in its own words. Only one of the two lanes touches 0152.
- **Locked out for good:** no, with should 5. A broken or hidden list is taken off in Customize.
- **The own row of a move:** no trap. Conditions are asked after the move's own change, so "Not done yet" no longer holds the record that is being done.

## Is it too big? What can wait
A little. First: the fact, `askReadyBefore` at the close and at moves, the table, the wall, the kind and the form, going past. That meets the brief. **Can wait:** the other doors (stock, bookings, clocks), each offered on the day it asks; the source "Ready before" on a record's page; the assistant's words.

## Its questions
It asks none. The three things it lists for the owner (two functions, going past needs the right to the press itself, no new right) are complete and rightly named.
