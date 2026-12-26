# EXCHANGE-ASKS-1 — An exchange that asks what the company wants to know

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/EXCHANGE-ASKS-1` from 610cd3762 (BATCH-274), with RECORD-FOLLOWS-2 eade228d1 merged in. Critical by content: bookings, stock, records. PROOF-3 rows (7), (8), (6). No new permission, role, account, grant or tax rule. Migration 0343 and operation reader 252 (0328 and 241 in the lane). No question to the owner.

## What exists and is reused
- "Can be exchanged" is a setting of a booking role (`addBookingSlotTasks`, `exchange`); its step is `swap`, and `booking_fulfil` is the one place every door passes. The history keeps a `reason` already; it was optional.
- An exchange can open ONE record (GREEN-TAG-1 `opens`), in one commit: companies use it for the check of the one that comes back. That stays.
- RECORD-FOLLOWS-2: a record with a day has a delivery and a collection job in one list, moved and called off with it.
- The review of a hand-over has a place for a sentence that stops nothing; the signatures of a record have a reader.

## What is new
All on the same choice, no new kind of change; each off by default, and without them a design keeps its bytes. Allowing it again with other choices replaces them.
1. **Only of the same kind.** The company names a link of the booked type. The database compares it on the two, under the locks that hold both; another one, or one that is empty on either, is refused. The page refuses it before the yes and names both kinds as far as the person may read them.
2. **A reason must be typed.** Refused without one, blanks too. It stands in the history and on the page of the record that booked: when, which one took the place of which, why; before the hand-over too.
3. **The exchange is written down.** The company names a type of its own, its links to the record that booked, to the one that comes back and to the one that goes out, its day, its reason, and copies. It is made in the commit of the exchange, beside the check. Its two jobs are two buttons and two rules on that type, RECORD-FOLLOWS-2 as it is; the person reads them before the one yes. Before the hand-over nothing is written down: nothing travels twice.
4. **The undo.** The company may name the action that calls that record off. When the next exchange puts the first one back in its place, and the record is in the stage from which that action leads, the action is made and no second record: its jobs are called off by their rules, a started one stays and is named. In any other stage the exchange was carried out, and this one gets a record and a pair of its own. The page says which, and the way out.
5. **Hand over**, by the record's own button and by a step of another record: one sentence for the signature places without a standing signature (never asked for, open, declined, voided). It refuses nothing, and says nothing to a person who may not see signatures.

## Told apart
The record of an exchange is found by the request that made the exchange, never by its type, links or day: one typed by hand is never taken for it. What its stages mean is only what the company names here.

## Doors and functions that changed
- Customize: `booking-slot-exchange.ts` (choice, sentences, form, assistant); the compiler asks `exchangeAsksProblem`, with the rules of an opened record.
- The gateway opens the second record as it opens the first, and calls the old one off through its own action with the person's own right; the follower's reach has the exchange, with its stock, its diary and both units in the one lock order.
- A press on a booking that moves stock can be rehearsed: as a list's step since 0281, the trial writes its own approval and takes it back.
- Migration 0343 (0328 in the lane), five functions from their last text: `booking_fulfil`, `booking_live_answer` (since CHARGE-FAST-1 the one text behind `booking_owner_live`), `booking_linked_state`, `staff_member_closed_part`, `staff_part_waits`; four new internal ones.
- Real sign-in: the part `asks` is closed in the worker's list and in both SQL functions.
- Assistant: it drafts the choice; it makes no exchange that opens a record, as before.

## Not in it
- The list to choose from still shows every one; another kind is refused before the yes.
- A day with an hour on the record of an exchange. A look at the reason on the unit's own page.
- An exchange cannot be a step of another record or come from a file; there is no such door today, and the database asks there too.

## Controls (`test/evidence/EXCHANGE-ASKS-1.expected-red.json`)
`ea1-other-kind-taken`, `ea1-reason-not-asked`, `ea1-review-leaves-an-approval`: bookings and stock, the only ones of the five areas it touches. All three red with exactly the tests they name, and restored. 35 older ones on the five functions point at 0343, two have their new text (`gt-exchange-before-the-hand-over`, `pairs-booking-leaves-nothing-behind`); all 7,759 find their text once. Those were not run red again.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Types, lint, the format of the changed files, the production build, `regen-shared --check`: pass. `check:schema`: 328 migrations, no drift.
- PostgreSQL after the cure of B1, all pass: exchange-asks 8, -page 5, -shared 5; returned-unit-exchange 2, -check 1, -holds 6, -rules 6, -recorded 1, -assistant 8, -repair 1; delivered-unit 24; unit-exchange 20; proof3-long-run 21.
- PostgreSQL before that cure, all pass, not run again: record-pairs 7, record-pairs-booked 5, record-follows 9, -steps 5, -doors 5, returned-unit-stock 3, several-units 26, proof-hire-stock 21, hire-corrections 7, hire-dates 6, hire-right 8, pause-rent 1, pause-rent-exchange 3, billing-exchange 1, owner-clicks-unit-exchange 1, whole-shops-exchange 1, staff-finished-goods-closed 1, booking-edges-exchange 3, -exchange-return 12.
- Every unit file ran and passes; those that were red at first (own pins and counts, or memory and load) pass when run again.
- Every architecture, compiler and integration file ran. Red here only: dependency-boundaries 3 and repository-hygiene 1 (no Docker), test-lock-observability 2 (the sandbox user is root), the compiler's performance-budget 2 (needs an idle machine). CI must show these green.
- Not run: the other PostgreSQL files, the whole matrix, the full `check:language-coverage`, a click through the new Customize form in a browser (its posts are tested).

## Review
Code review of e18a51c96 (`origin/claude/review-EXCHANGE-ASKS-1`): REVISE, one point. B1: with units of a type that all companies share and "written down", every exchange failed at the yes. Red first (`exchange-asks-shared`), then cured where it arose: `opened-records.ts` asks a company of the record of the step alone, never of what it books. That mends the older Return that opens a record too (GREEN-TAG-1).
Second read of 30190d820: ACCEPT, no blocking point. After it only a named return type for the build and where proof3-long-run reads the reason (0b9b1a5f3).

## Filed
- A followed exchange takes the row of the unit that goes out before that unit's diary, a Hold the diary first: the two at once can deadlock. One is rolled back, tried again, then told it is busy; no wrong data. Better: both diaries, in key order, before the company.
- A type that is also the follow-up of a due rule: with one still open, the exchange points at that one and writes none.
- A required text filled by the reason while no reason must be typed: a blank one refuses only at the yes.
- PROOF-3's long run is taken over from fed57069a with the kind and the reason switched on, and its rows (6) and (7) turned round. Its company has no room for one more record type, so it writes no exchange down; `exchange-asks` has a company that does.
- The assistant's text and schema changed, so two of the five pins of "customer B" in `company-rule-pins.json` were taken again; its release, targets, prompt and approver's text are the same to the byte.

## Test it yourself
1. Customize: a type Size, a link Size on the thing you hire out. A type Swap with a Day, a text Why, a link to the hire and two links to the thing; stages Open, Carried out, Taken back, with “Take back” marked as cancelling. A type Trip with Direction, Day; two buttons and two rules on Swap, as in RECORD-FOLLOWS-2, for Open and Carried out.
2. On “Exchange”, choose: the same Size; a reason must be typed; write each exchange down as a Swap; Take back. Publish.
3. Hand one over. If the hire has a place for a signature, the page says that nobody signed. Confirm.
4. Exchange it for one of another size: refused, by name. For one of the same size without a reason: refused. With one: you read the Swap and both trips, and say yes once.
5. Put the first one in order, then exchange back: the Swap and both trips are called off. Do it again after “Finish” on the Swap: a new pair.
