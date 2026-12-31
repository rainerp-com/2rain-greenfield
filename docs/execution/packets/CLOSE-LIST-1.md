# CLOSE-LIST-1: "ready before", a list that holds back a step until it is empty

Status: CODE FINAL
CI tier: pull request
Branch `packet/CLOSE-LIST-1` from main b4d5630f7. Critical: the close, a migration (0408, provisional; the join renumbers). Invented names and amounts only. No PR, no full run.

**For the owner first: new functions and rights. None is taken as given.**
| Function (login `north_star_runtime`) | Does | What it asks inside |
|---|---|---|
| `platform.ready_before_keep(uuid, jsonb)` | keeps what was asked at a press, and the reason of whoever went past | the press is of this very transaction; its release has this check; going past is allowed for it; a reason |
| `platform.ready_before_past(uuid, text[])` | reads the kept reasons, for the list "Gone past" | the sign-in's own customer, one company, the record types the reader may list |
No new login, role or table grant. Going past needs the right to the press itself and a check that allows it. The kind `declareReadyBefore` stays closed in the real sign-in.
Also new: **two tables that no login reaches directly.** `ready_before_answers` keeps what was asked at a press and the reasons of whoever went past; it is never changed and never deleted. `ready_before_boundaries` says which press closes what. **Closing the books has one more check, when it is saved:** the database refuses a close whose lists were not asked. Where a company put no list before the close, closing works as today.

**A company adds this by** putting "ready before" on a press or move, **sees then** what is still open, who has it and until when, **and without it** the press works as today.

**RULE ZERO.** Blocks: any saved list, a company's own record type, the press. No engine learns of a list, and no line here knows a page or a type.

## What it is
| Part | Where |
|---|---|
| The fact "this list has no rows" (`listEmpty`) | `record-fact.ts`, answered in `ready-before.ts` of the provider |
| A check: list, tab, up to the day of the press, link to this record, who, until when, may be gone past | `readyBefore` of the design, 12 per press |
| Customize: one check per change; the same again changes it, `remove` takes it off | kind `declareReadyBefore` |
| The one place that asks, **and where LOCK-PARTS-1 asks** | `askReadyBefore(client, view, waits, record)`, under the locks of the press |
| The list "Gone past", which stays when the checks are taken off | `ready-before-source.ts` |
**Items need no block:** an item is a record of the company's own type; the check is its tab "Not done yet".
## The rulings of the design read
| Ruling | Done |
|---|---|
| M1 offered only where really asked | `PRESSES_THAT_ASK`; `ready-before-doors.test.ts` of the architecture tests lists every door with "asks" or "not offered". Moves are asked by the one state writer |
| M2 a source that looks back some days | not offered, and the form says why; the same for every other way a list leaves rows out in silence |
| M3 `readyPast` | taken out in one place, part of the yes and of the form's key; the reason is tied to the press at commit |
| M4 all rows, or rows that name this record | the check says which, by a chosen link; the approver reads it |
| Locks | asked once before the lock, then after it within five seconds for all lists together (each statement gets only what is left), else refused in words; READ COMMITTED is asked at the press and tested with two connections |
| Never design, roles or sign-in | not offered; one sentence in the code and a test |
| Who and until when have rights of their own | a name that may not be read is left out, tested |
| Logs and automation | they keep the name of the list, no rows and no number |
| Fingerprint | over each row, its version and its values |
| The wall | for `close` rows of the ledger; a small table names boundary and press; an unnamed boundary refuses, so a later piece adds its own |
| Opening the books again | allowed; the approver reads that it can shut the way back |

## The close
The ledger's own function runs first and unchanged under the lock, then the lists are asked in the same transaction. A close by a road that forgot to ask is refused by the database at commit. One difference in words: the look before the lock comes first, so when a list is open and the books refuse as well, the person reads the lists first.

## Limits, said plainly
- A list of an engine stops at its own number of rows (1,000 to 20,000); above that the press refuses. More than 100 open rows cannot be gone past: nobody has read them. An automation, a linked step, the assistant and a company's own code never go past.
- A draft made after the lists were read is a draft in a closed month, as today, and cannot be posted there. A check knows now, not an earlier day.
- The same for a move: a row that somebody adds in the same moment, after the list was read, does not hold it back. "Finish" waits for the open tasks of a job, not for one added while it is pressed.
- "Gone past" shows a company's rows only to whoever may read that company in the list of companies.

## The other doors
| Press | Now |
|---|---|
| Taking, sending, receiving and returning stock on a record of one company | asks before it locks, and again in the transaction that moves the goods |
| Bookings: hold, confirm, hand over, return, exchange, cancel; also as a step of another press | the same |
| Starting a clock, correcting time, a pay rate, the work log | the same; nobody confirms these, so no reason and no going past. Stopping a clock is never offered: it would write down hours nobody worked |
| Posting a journal, the recognition run and its undo | ask at the common door, as the close does |
| Posting an invoice, a bill or a payment, and bank work | **not offered yet**: they go through the door that asks, but no test here proves it for them; a small next piece |
| Stock papers and counts that belong to every company | not offered: a list is of one company |
| A customer's answer by a link, a signature | not offered: they have no right to a list, so nobody could say for them that it is empty |
| The online card | not offered: money that was paid is written down whatever stands open |
**On a record's page** the company places the part "Ready before": per step what is open, who has it, until when. Nothing appears by itself. **The assistant** says the same before it asks for a yes, and stops when something new is open by then.

## Proofs
- `ready-before.test.ts` (PostgreSQL): the close with one draft bill and one bank line names both; past one with a kept reason; a made-up type; two people; no right; too slow; one list of slow statements, each under five seconds; the wall; a second company; 100,000 rows in about 0.1 s (all open, and one open).
- `ready-before-clicks.test.ts` (PostgreSQL): the pages, a linked step held back. `declare-ready-before-customize.test.ts`: every member; taken off, the design is as before.
- `ready-before-doors.test.ts` (architecture): every door, and every SQL that moves a stage without keeping a receipt, says "asks" or "not offered".
- `ready-before-doors.test.ts` (PostgreSQL): parts from stock with a reason, a booking confirmed twice, a clock clicked on its page; "a journal, a recognition run and its undo wait for the list": each is held, books nothing, and goes when the list is empty. Hand over, return, exchange and the work log go through the same call and have no case of their own.
- Controls, each seen red and put back: who may not see all of a list passes; a list that is too slow passes; five seconds for each statement; a journal that is not asked; other rows than the ones shown pass; the wall at commit; the reasons of another company; a reason outside the form's key; stock and a booking whose lists were not asked with their locks held.

## Checks
- PostgreSQL, green, some before the last small changes: the three files above, `ledger-close` (23 cases, the same before and after), `linked-step`, `approved-linked-step`, `linked-step-move`, `guard-move`, `source-lists`, `source-list-clicks`, `books-gaps-month`, `books-gaps-money`, `money-asks-void`, `bank-reconciliation`, `step-posting-approval`, `document-stock-issue`, `unit-stock-custody`, `line-stock`, `booking-edges-exchange`, `clock-corrections`, `work-log`, `record-parts-rights`, `trust-substrate`, `staff-open-kinds`, `workflow-engine-transition`, `migrations`.
- Unit, compiler, integration and architecture ran whole once, on slice 1; what was red was put right and run again with its neighbours. For slice 2 every file that touches it ran again, not the whole. Left red here and not by this packet: tests that need the pinned Node 22.22.2, a real docker, or a sign-in that is not root (zone-data entries, container guard, three of the locks; the base fails the same three here). "Ready before" goes together with every other part of Customize (part-pairs, none refused).
- After the read of the code: a journal was refused as "of every company", for a type we ship says its company by its own get; now it is offered. The reader of a press's company no longer needs files to be set up. The four "ready before" files, the unit test and the two censuses of doors and state writers ran again on Node 22.22.2.
- Types (both), ESLint, Prettier, regen --check, expected-red list: clean. No full run was started.

## Test it yourself
1. In Customize, make the list "Not in the books yet", then "Ready before": the press "Close books through", that list, "may be gone past".
2. Leave one bill as a draft and close the month: it is refused and names the bill. Write a reason and go on: the month closes, and the list "Gone past" shows your reason. Take the check off: closing works as before, and the reason stays in the list.
