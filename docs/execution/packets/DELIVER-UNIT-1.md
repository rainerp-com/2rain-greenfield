# DELIVER-UNIT-1 — a linked step hands over or takes back a unit whose stock moves

Status: DESIGN (ready to read; building goes on)
Branch `packet/DELIVER-UNIT-1` from `origin/packet/BATCH-263` 088454c48. Critical: stock, bookings. Released from the hold by the owner on 2026-12-23 for exactly this gap.
Trades that use it: rental (a delivery job puts the hire out, a pick-up job brings it back) and repair (a drop-off visit hands over the loan unit, the visit that brings the repaired one back takes it in). No trade word in code.

## Searched first (what exists, reused as it is)
- LINKED-STEP S1/S2: a move on record A also does Hand over or Return on the booking of the record its link names, in one transaction. It calls `platform.booking_apply` alone, so `compiledLinkedSteps` refuses a role whose unit is stock.
- UNIT-STOCK-1/2: `postUnitTransfer` in the posting kernel: stock keys, booking engine, one pair of movements. `booking_stock_paired` (0221, 0254) refuses at commit a hand-over without its stock, or stock without its hand-over, whatever the door.
- UNIT-EXCHANGE-1: the kernel already posts inside a transaction its caller opened (`joined`).
- STEPS-1/2: one lock plan for a list; the rehearsal; a step is a request of its own.
- GREEN-TAG-1: a Return that also opens a record. Refused today as a linked step.
- Unmerged branches: none does this. LEDGER-ENTRIES-1 is **not needed**: a unit's transfer writes a `neutralTransfer` outcome and no ledger entry (0224), so the journal's one entry stays free. To be proven with stock in the books, alone and beside a step that issues an invoice.

## Design
1. **Compiler.** The refusal goes for `start` and `return` of a unit role with `booking.stock`. Everything else stays refused. New operation reader 197, asked only when a release declares such a step: an older runtime would call the booking engine alone and every press would fail at commit.
2. **One engine.** What the booking's own button does after its checks (read what moves, attest the stock grant, `postUnitTransfer`, turn a stock refusal into words) moves out of `booking-capability-executor.ts` into one file that both the button and the step call. The step hands the kernel A's own connection. No second path, no SQL that writes stock.
3. **Review.** The step's line also says: the unit, the item, from where to where, its own number, and that the use (and what is charged by it) starts, or ends, when the person confirms. The reviewed token binds item, both places and number. Names are read under the person's own reads; one they may not see is a refusal.
4. **Rights.** The move's right, the hand-over's right on B and the stock operation's own right are each the pressing person's, asked at the review and again at the locked policy epoch. No permission, grant or role is added.
5. **Lock order** (ADR-0093; ADR-0094 point 9; ruling K1 amendment A): stock keys of the unit's item at both places, in the one sorted plan `#lockListStock` takes before the press's key; then the press's key, the fence, A, the booking diary, B and the unit, the policy epoch, the item and places. This is the order of the booking's own button with A in front of the diary, where LINKED-STEP S1 already has it.
6. **All or none.** No savepoint of its own. The unit read again under the locks must be the one reviewed (item, places, number), else "changed; check and confirm again" and nothing is done.
7. **Refused by name, nothing done:** a unit out on another record, down, reserved by an order, not in stock at the place its record names, with an empty item or place, a closed stock period, no right to move stock. The engine's own sentences, with the unit and the place.
8. **Swapped unit:** the unit is always read from the booking, never from A. An exchange after the review changes the booking's revision: refused, review again. An exchange before it: the page names the other unit.
9. **Already out / already back:** as today, recorded and nothing moves, so no stock is asked for either.
10. **Undo:** the booking's own way (Return on the booking; a new booking after a return). A's page says so and names the unit; the booking's page names the delivery that handed it over (`linked_step_runs`, exists).
11. **A Return that opens a record** (the return check): the same confirmation opens it, through GREEN-TAG-1's host, for the booking's record and not for A. Named on the page before the yes. A list that also drafts or posts, and a move that opens a record of its own, stay refused beside it.
12. **Customize and the assistant** offer the step from the one choice list both read; the approver's text says that stock moves with it.

## Claims to prove, one control each
Stock and hire move together or not at all; the same press twice moves once; two people at once: one wins, no deadlock; another company's unit never moves; no stock right, no hand-over; a unit changed after the review is refused; an app that has not added it keeps its release digests; an older runtime refuses the release; a rollback while a unit is out waits as today.

## Not in this packet
Pools, classes, sets and exchanges as a step; a stated time (the step records the moment of the yes); choosing another place on return.
