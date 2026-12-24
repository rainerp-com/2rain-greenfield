# DELIVER-UNIT-1 — a linked step hands over or takes back a unit whose stock moves

Status: BUILT (joined by BATCH-266; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51518494159
Lane 2026-12-23, `packet/DELIVER-UNIT-1` from `packet/BATCH-263` 088454c48, with LEDGER-ENTRIES-1 merged in. Tier: Critical (stock, bookings). Reader 197, migration 0281 (0273 in its lane). No permission, grant, role, change kind or setting is added.

## What it does
A driver presses "Delivered" on the delivery job. The page says which unit goes out, from which place to which, from which day and time the hire counts, how to give the real time if it was earlier, which other booked units this does NOT hand over, and how to undo it. After the yes the job is done, the unit has left stock and the hire is out: all three in one commit, or none. A pick-up job does the same the other way, and opens the return check if the booking's own Return does.
Two trades use the same part: rental (delivery and pick-up of a hire) and repair (a visit that lends a unit out, and the one that takes it back). No word of either is in the code. An app that has not added the step is byte for byte the same.

## How
- One engine: what the booking's own button does after its checks is now `unit-stock-transfer.ts`, and both the button and the step (`linked-step-stock.ts`) call it. The step gives the stock kernel the connection of the action, so there is one transaction.
- Locks (ADR-0093, ADR-0094 point 9): the stock of every unit of the list first, in one order, then the press's key, the job, the booking, the unit, the item and places. With two journal entries in one press the unit's keys stay first in the plan of LEDGER-ENTRIES-1.
- The stock approval is given before the transaction, so a press needs no second connection.
- A review tries the list out in a transaction that cannot commit. 0281 lets that trial write the approval row it needs itself, only there, only for the person who reviews; nothing stays.

## Claims, and where each is proven
1. Exactly one unit moves, with its job and its hire, or nothing: `delivered-unit` (0/1 at both places, four movements after the round trip, a planted fault after the posting).
2. The same press twice, at once and later: one movement. Two people on two jobs, or a job and the booking's own button: one wins, the other is told, nothing deadlocks. Two lists over the same two units in opposite order, handing over or taking back, also where the check is what the unit is due for: one wins whole.
3. Refused by name and nothing done: a unit that is down (at the review and at the press), out elsewhere, kept elsewhere by now, not in stock where it should be, other stock than was read, no right to move that stock, a job of another company.
4. Pressed late with the real time: hire and stock carry that time, also once the booked hours are over (review round 1). A time that is typed and not read back confirms nothing and is shown again. Too far back, still to come, before the hand-over, or without a note: refused before the yes.
5. One return, one check, counted in the database: the button alone, the action alone, both at once, the same press twice, after an exchange, two returns in one press, a check open already.
6. No approval is left by a review, and a trial's approval works nowhere else (called directly as the serving login).
7. Beside an invoice and parts taken at cost: two journal entries, none for the unit, and a refusal of the unit keeps both back.
8. Published on a running app: a unit that left before its role became stock comes back without stock and without an error; the next one moves with it; going back waits while one is out.
9. Clicked in a browser: the step is chosen in Customize, approved, activated, and used for a delivery and a pick-up. The assistant drafts the same change as the form.

## Decisions
- Undo is the booking's own Return. The job stays done; pressing it again hands nothing over.
- A unit marked down is refused by the booking engine, as on the booking's own button. The job says so before the yes, with the stage and the record that has it, as far as the person may read that.
- The real time is asked only where the unit is stock; other linked steps keep recording the moment of the yes.
- The time field stays for a role with 0 late days: the engine takes an earlier time of the same day there, which is the one-day hire of the review's blocker 2. The page says how far back the role goes, and refuses more before the yes.
- Once the hours are over the engine marks the booking a no-show by itself; its own Hand over still takes the real time from there, so this one does too. 0281 adds that booking to what the step reads. One a person marked stays closed.
- 0281 replaces the bodies of two functions (0099, 0139) and gives nobody anything new. Next free number, without a gap.
- The refusal "Remove that linked step first" is gone from the stock setting: a role may become stock while a step uses it. The approver reads that those steps move stock from then on.
- Kept refused: a Return that opens a record beside a step that drafts or posts, on an action that needs an approval, or on one a customer decides.
- Controls of older packets whose text moved name the new place; their claims are the same (GREEN-TAG-1, LINKED-STEP S1 and S2, UNIT-EXCHANGE-1, UNIT-STOCK-1, X9-S1B).

## Listed
- Two records opened by one press: the answer links the first; both stand on the booking and in their lists.
- That a due check is open already is not said before the yes for a linked return; it is taken over, as with the button.
- Pools, classes, sets and exchanges as a step are not built.

## Gates
Run in the lane, on its own PostgreSQL 16 and Node 22.22.2. Review: ACCEPT at 77da84051; after it only tests, lists and controls changed.
- Typecheck, eslint, prettier, `regen-shared --check`: clean. An app without the step: release digests before and after are equal (the shipped app, a linked-step release, a stocked-unit release).
- PostgreSQL on the final code, 29 files: 247 tests pass, 2 fail. The packet's own seven files: 44 of 44. Before review round 1, 23 more neighbour files: 141 pass, 2 fail.
- Those 4 failures are not this packet's: `returned-unit-exchange` (2), `returned-unit-check` and `returned-unit-repair` fail at the same step on the base without this work (088454c48). The batch has changed the first since.
- Unit: all 379 files pass on the final code; 3 lists that name every button, reader and table needed this packet's (and LEDGER-ENTRIES-1's) entry and pass with it.
- Architecture: 419 of 426. Six fail on the base in this sandbox too (no real Docker, and root can write everywhere). One is open: 305 shards put 33 files in one evidence download, the limit is 32. The integrator repacks; the packer reaches 301.
- Controls: this packet's 19 and the 9 older ones that moved are red and restored. 13 of the 19 and 8 of the 9 ran before round 1; their lines did not change.
- Not run: the full CI matrix, and the whole PostgreSQL suite.

## Test it yourself
1. Customize, "A move on Delivery also does a step on a linked record": choose "Hand over", read that its stock moves with it, approve and activate. Do the same for the pick-up with "Return".
2. Book a unit that is in stock, make a delivery for that booking and press its button. Read the unit, both places and the start. Confirm: the unit is at its out place, the booking is out, the job is done.
3. Press a pick-up: the unit is back, and the return check is open if your Return opens one.
4. Book another unit, mark it down, press its delivery: you read why, and nothing happened.
5. Press a delivery a day late and enter yesterday's time: the hire starts yesterday.
