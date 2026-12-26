# LOST-SAYS-1 — a list of steps says what happened, in the company's own day

Status: BUILDING
CI tier: pending full
Branch `packet/LOST-SAYS-1` from `packet/BATCH-276` 45ab775a9 (all 17 pieces joined). Critical: money, stock, bookings (part 7). No new role, permission, ledger role, account or tax rule; no question is open. No migration is planned.

## What exists and is reused
The list of steps and its rehearsal (`#invokeActionList`, `openStepList`, `#lockStepList`), the sentence of each step (`step-actions.ts`), who was first (`press-told.ts`), the undo's plan (`press-steps.ts`), the company's calendar (`business_calendar_read`), the one row-lock helper (`lockStepRecords`).

## What is new, by part
1. **The company's day.** One helper, `company-time.ts` in the runtime: a day in words ("3 December 2026"), or day and time where the time matters, in the company's zone. A closed period that ends with a day is said by that day. Every page sentence that shows a UTC time or a stored date-time takes it.
2. **True reason.** A review may use 5 s for a statement and 15 s in all; a slow step ends it there, and every passing fault was called "something changed". A refusal now carries what it was: a time limit, somebody else's lock, or a change. A review that ran out of time is tried once more by itself (it writes nothing); a yes is not. A change by somebody else keeps its words and never passes.
3. **Repeated press.** The same request reads the stored answer: the same steps by the same names. Every step has a name of its own. A request sent again after its undo says that it was done and has been taken back since.
4. **Tax code in the review:** each line shows the code that Issue will give it by the company's own rule.
5. **Who was second** reads what happened, by the record's name, where he may read it; else today's words.
6. **"A draft invoice exists"** where the lines to be billed stand on a draft already.
7. **Locks, one order** (table to follow): `keysOfTakeBack` also names the unit and the added line, so the undo takes the unit's diary with the keys and all its rows in the list's one `lockStepRecords`.
8. **Generic:** 2, 3 and 5 stand in the shared list, and are proven with a repair shop's "Finish job" too.

## Doors and functions that change
`semantic-operation-gateway.ts` (`#invokeActionList`, `#rehearseActionList`), `step-actions.ts` (both), `operation-fault.ts`, `linked-step-review.ts`, `press-told.ts` (both), `plain-refusals.ts`, `press-steps.ts` (`keysOfTakeBack`, `takeBackPlan`), `module-runtime-interpreter.ts` (`#lockListStock`, `#lockStepList`), `inventory-posting-service.ts` (the closed day), and the pages that print a UTC time. No door, right or grant is added.
