# SEVERAL-UNITS-1 — one order holds several units, each on a line of its own

Status: BUILDING (read answered; slices 1, 2a, 2b go live together)
CI tier: pending full
Branch `packet/SEVERAL-UNITS-1` from `packet/BATCH-270` `b07ff7aaa`. Critical: money. From PROOF-2's list, HIRE S40, S17, S5. Trades: rental yards, tool cribs, loan units of repair shops, events. No trade word goes into the code.
**[ran]** = on PostgreSQL on this base. **[spike]** = the same with two guards lifted in a throwaway copy, not committed. The rest is read.

## The six proofs with two connections: ALL HOLD (`several-units-locks`, 15 checks)
The locks themselves, by the product's own functions, on one order with two units out. The order: coverage of the ORDER, then of each unit; the draft; the order FOR SHARE, then lines by ID; every booking in ONE call; agreed prices by record, last.
| | Holds | The same done wrong |
|---|---|---|
| 1 Two Generates | the second waits, one draft, 720.00 | without the order's row: two drafts |
| 2 Two Issues sharing both units | the second waits, then goes on | one unit at a time, or a price lock between: PostgreSQL ends one (40P01) |
| 3 Issue beside the next period's run | one waits, both finish | as 2 |
| 4 Return or exchange of a unit | waits; the bill has the old use whole or the new | the cursor differs, so an old bill is refused |
| 5 Edit, add, remove, copy lines | they wait or go beside it; a new line is for the next press | a line held before its order: 40P01 |
| 6 Void, and a price agreed on a unit | a Void is seen whole when all is read in one statement | unit by unit: half of it; price before coverage: 40P01 |
A draft in 1 and 6 is a row in a test table; the product's own draft follows with slice 2a.

## Answer
A LINE that holds a booking already does nearly all of it. Only its PRICE is refused, and the units would stand on separate drafts. So: let a line do what its record can (LINE-PRICE-1, planned in LINES-AND-BUILT-IN-1, never built). No new kind of booking.

## What exists
- **[ran]** `several-units`: an order with a line for each unit, set up with Customize's own forms. Each line has its dates, stage, booking, hand-over, return and exchange. Stock 3/0, 1/2, one back early 2/1, the other exchanged, 3/0. The order refuses to close while one unit is out, and names it.
- The billing engine reads a customer and currency from the line's record (`canonical-model/engine-role-source.ts`, G1). Generate already fences that record beside the line (`billing-generate.ts`, `reviewed.source.parent`).
- **[ran]** `several-units-kind`, S17: three of a kind, one booked by name, so asking for 3 is refused, 2 goes through, and then nothing is free by kind or name. **PROOF-1's S17 test declares it the wrong way round** (the pump as the kind). With the kind as the class and the unit as its member it is accepted today, for units that are not stock.

## What stops it
1. A price on a line: "Choose a listed company-owned record type you built." Guards: `customization/billing-binding-draft.ts:298`, `apply/billing-binding.ts:298`; its role checks refuse a parent's customer and currency; the quote never names the parent's read.
2. **[spike]** Without them: 270.00 and 450.00, the second after an exchange; pressed twice, once; voided and billed again, once each; a customer's own price 210.00. But **two drafts**: Generate looks for an open draft among the charges of ONE record (`reusableDraft`).
3. **[spike]** The order moves (closes) after a draft was made: Issue says `openItem.lineSourceChanged` until that unit is generated again. On one shared draft, one stale unit holds back all the others.
4. S17 for units that ARE stock: refused in both orders (`booking-slot-stock.ts:261`, `document-posting.ts:925`). A booking by kind has no page and no hand-over.
5. S5: one time price for each type ("a second time charge would bill the same days twice"); the rhythm is part of that price.

## Two ways
| | A. A line does what its record can (recommended) | B. A record holds several bookings of one role |
|---|---|---|
| Change | Price form and binding accept a line; Generate works for the whole order | Drop `booking_live_owner_slot`; every reader of "the booking of this role" gets a list: pages, exchange, corrections, dates, pauses, closing, billing |
| Own dates, price, state | The line has them | Must be invented on the booking |
| Cost | Medium. No migration expected, no booking file | Large. `booking_apply`, `booking_owner_live` and most of `booking-*.ts` |
| Risk | High in one place: Generate | High everywhere, and it meets both lost-unit lanes |

## Way A, in slices
1. **A price on a line.** Customer and currency may be the record's, dates and booking the line's. The form says "Customer (of the Order)". A line is offered only if its record has a required customer link. Nothing else becomes billable: clocked time on lines stays refused.
2. **One draft for each order, customer and currency.** "Generate charges" on the ORDER takes every unit that is due, in one transaction, all or nothing, and names the unit that stops it. The button on a line does the same for its order, so no stale unit is left behind (stop 3). Each invoice line names its unit ("Unit 1, P-1, 1 to 4 June"). A unit still out is billed to date where the rule bills along the way, otherwise left out and named. More than 60 periods: refused in words, as today.
   - Locks: the order's own coverage row first (`billing_coverage_lock` takes any record), then each unit's, by line then plan. Two people at once: the second finds the first's draft. **To prove first, with two connections.**
3. **Kind beside name for stock.** Allowed while no booking by kind can hand over. New: "Choose the unit" turns the reservation into a named booking in ONE transaction; doing it in two steps would count the unit twice. Needs a migration (0304) and booking files: only after the lost-unit lanes have joined.
4. **The rhythm follows the customer (S5).** A price rule may hold only for records whose choice field has a given value. Two time prices are allowed only on the SAME field with different values, so never both. The order takes the value from its customer; one order may differ until its first bill. Payment days per customer are not in it.

## Doors that must hold
Price form, rate plan form, assistant and import of a design; Generate on order, line, list and daily run (one draft each); charge preview and "charge so far"; prices per kind and customer; credit for unused time; Void; removing a line with a booking or a charge (not tried); merge of two orders. Rights: whoever may not read the order gets no amount, not 0.00. The binding's own rights are copies of the line's, as on a record; no new role, account or tax rule. Company B: the price form lists lines only where a company has such lines; compare `company-rule-pins.json`. Closed in the real sign-in until reviewed.

## Money, stock, undo
- A 90.00 a day for 3 days, B for 5: 270.00 + 450.00 = 720.00 on one draft, two lines. A back, B out: 1 free of 2.
- Stock moves with each line's hand-over, as today. Nothing changes there.
- Void frees both units, each billed again once. A line's booking is cancelled alone.
- **New harm to close:** a record AND its lines both billed by agreed dates would charge the same days twice, and the check compares one type only. Allow both only when each bills hand-over to return: one unit cannot be out twice.

## A company with one unit for each order today
Nothing is converted. It adds a line table with a booking and a price; open orders finish as they are, new ones use lines. Both count the same units, so neither can double-book. "Hold" on the record is then taken off by retiring that role.

## Booking files (named, not changed)
Slices 1 and 2: none. Slice 3: `booking-slot-stock.ts`, `booking-class.ts`, `document-posting.ts`, `booking-capability-executor.ts`, `apps/web/src/booking-task.ts`, SQL `booking_apply` and `booking_apply_class`. Beside us: HIRE-FAULTS-2 changes the executor too; SECTIONS-ONE-BILL-1 makes one draft for documents and does not touch `billing-generate.ts`.

## For the reader and the owner
1. S40 wants every unit cut at the same 28-day moment, from the order's FIRST hand-over. Way A counts from each unit's own. With "when it ends" or calendar months it makes no difference. Which is wanted?
2. Is "Generate on a line bills its whole order" right, or should one unit be billable alone?
3. Slices 1 and 2 go live together: slice 1 alone gives a customer two invoices.

## Tests on this branch
RED until the build: three WANTED tests in `test/unit/several-units.test.ts`; `test/postgres/several-units-money.test.ts` (here it stops at setup; in the spike only "one draft" fails). GREEN and to stay: the other two unit tests, `several-units`, `several-units-kind`. S5's refusal is held by `proof-refusals`. No product code changed.

## Gates (sandbox PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
Typecheck, eslint, prettier, `regen-shared --check`, shard packing: clean. `several-units` 5/5, `several-units-kind` 1/1. Red as intended: 3 of 5 unit tests, and `several-units-money`. Not run: full CI, any clicked page, two connections at once. The red files are in the test lists, so this branch must not be joined before the build.
