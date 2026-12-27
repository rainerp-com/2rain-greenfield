# RENT-STOPS-1 — Four moments of a booking: out, stopped, collected, back

Status: BUILT (accepted by the code review at 212e007a6; full CI rides the batch)
CI tier: pull request
Branch `packet/RENT-STOPS-1` from `packet/BATCH-276` 0b441ccf4. Critical: money, bookings. No new role, permission, ledger role, account or tax rule. No question to the owner. Trades: hire of machines; a workshop that lends a replacement; tools sent out to a site.

## Looked first: what exists and is reused
- **Stopped is there already:** "Stop the charge" (PAUSE-RENT-1) writes a stretch of time of the reason `operatorRequested` on the booking's use, now or on a day to come; it ends at Return. Every price reads such stretches, so **no price code is added**. The unit stays booked and out.
- **Missing:** nothing says that it was fetched; a stop that has begun has no other time and no undo, only "Charge again"; the job follows a date of the record or the booking's end, never the stop; the unit's page says who has it, not where it is.
- **Reused:** the use and its revisions, `correctActuals` and its right "Correct ... hand-overs and returns", the days a role may be corrected, `recordFollowers`, the one sum of what is billed and owed.

## Design
1. **Collected is a third reason (`collected`) of the same stretch.** It opens when the thing is on the truck and ends at Return. So without a stop the charge ends when it was collected; without either, at Return; with both, at the earlier. No table, state or stock movement: the booking stays in use, so nobody else can have the unit.
2. **Order:** out ≤ stopped ≤ collected ≤ back, asked once in `booking_fulfil`, whichever is entered first. A stop planned for later than the collection is taken off by it, as Return does today. After the collection the charge does not start again and the unit is not exchanged: record its return, or take the collection back.
3. **Correct or take back** a stop or a collection: another time or "it never happened", with a reason, by `correctActuals` on a binding that says `records: moments`; it touches nothing else and moves no stock. Out and back keep their own correction (HIRE-CORRECT-1). Nothing issued changes: the next bill has the rest, or the credit is named.
4. **The job follows the stop.** A follow rule may name a role of the first record: `date.stopOf: <slot>`. Its day is the day of the stop, else the record's own date the rule names (`date.from`, now optional), else none. It is read from the booking, never copied onto the record, so every way of stopping counts: at once, a day typed for later, the agreed end of the booking, a correction, the undo. Moved, called off and left alone as RECORD-FOLLOWS-1 does it. The doors of a booking that move no stock do it in the press; one that moves stock tells what is left, as every posting press.
5. **Where it is:** the unit's page and its list, the record and the calendar read one function: with the customer, on its way back, yard. The company may give the three its own names.
6. **A driver's job** may record the collection as a step of its own action, as it does Return today.
7. **Customize:** one choice on a tracked unit role, "It is collected before it is back" (`addBookingSlotTasks`, `moments`), with the three names. Without it a design keeps its bytes. In the assistant from the same catalog; closed in the real sign-in (`staff_member_closed_part`, both walls).

## Answers to the design read (note 20a9231f2; all built)
- **B1** Down time that a stop or a collection ended goes on when that is taken back, and ends at its new time when it is moved: 150.00. **B2** A planned stop that a collection took off is planned again when the collection is taken back or moved past it: 330.00. Both also after the return and after a return that is taken back.
- **B3** Collected or back: no rule makes or takes up a job. **B4** The job has the day of the stop, written in the same press by its own Edit, also when the button is pressed by hand.
- **A plain date stays plain:** the page says "Pumps is charged until its charge is stopped, or it is collected or back. 'Ends at' does not end the charge.", and Customize says it beside the date.
- (a) A stop or a collection heard of after the return is a correction with a reason: 240.00 instead of 300.00. (b) "Collected" asks the right of Return, a correction the right "Correct ... hand-overs and returns". (c) A stop after which the charge went on is history. (e) Two rules on one stop that make the same type are refused in Customize. (f) Lines with a stop and no typed date are asked too. (g) Units that are stock: neither moment moves a piece. (h) Once it is collected the page says "credit it", because no later bill comes. (i) Stretches that overlap count once, in the price and in the words. (j) The late list, the calendar, both lists and the unit's page say the place. (k) A loss dated before the collection is refused with both ways out.
- **(d) in part:** a second stop after the job was started or done makes no second job, and the page says to add one by hand in the job's own list. The button itself still refuses a second one: the once-store (0274, 0308) lets one go only where the first was called off or archived, and opening it would let any button raise twice. A job added by hand does not follow the stop.
- **Found by its test:** where hours are billed by readings, a stop with a collection behind it asked for a reading at the collection too. It asks for the one of the stop only, and says "its charge stopped", not "it was down".

## Answers to the code review (note bf6a67791; all four built, each with its figures)
1. **A planned stop is never lost.** `booking_stop_taken_off` is the one question whether a stop still to come was taken off by a return or a collection; `booking_stop_passed` (0293) asks it too, so a return that is taken back or moved finds the stop also when the collection was taken back first: 330.00 both ways.
2. **The page prices what is billed:** it says that the stop counts again and names 330.00, while the unit is out and once it is back.
3. **A mistake can always be taken back:** a stop comes back only where no stop was recorded since: 210.00, for the collection, the return and a moved return. Where that later stop is taken back too, the planned one counts again: 330.00.
4. **Another company:** `booking_places` returns the company of the hire, and the right is asked there; else the plain "With the customer".
- **Ruling, one moment:** `north_star_internal.booking_charge_ended(booking)` answers when the charge ended or will (stopped, else collected, else back; null while it goes on). FACTS-OF-DATES-1 calls it at the join.

## Doors and functions that change
- **Migration 0348** (provisional; the join renumbers): the check of the reasons on `booking_use_revisions`; `booking_fulfil`, `booking_apply`, `booking_linked_state`, `staff_member_closed_part`, `staff_part_waits` from 0347 and `booking_owner_pauses` from 0336, each whole with marked additions; `booking_stop_passed` from 0293; new `booking_moments`, `booking_charge_ended`, `booking_stop_taken_off`, `booking_correct_moment`, `booking_late_moment`, `booking_stop_day`, `booking_pressed`, `booking_places`. No table, permission, role, table grant, ledger role or account. Operation reader 256.
- One reading each: `booking-binding-schema` (`records: moments`, `places`), `billing-pauses` (refused beside a rule on agreed dates, in advance, to the agreed end or a least time, in both orders), `pause-words`, `record-follower` with its host and form, `booking-places` for every page and list, `booking-moment-review` for the page before the yes, the step `collect` for a job's own action.
- Locks: the order of ADR-0094 point 9 as "Change dates" takes it; the driver's action takes the first record and its unit before its own row.
- **Closed in the real sign-in** by both walls, as every new part.

## Meets
- **LOST-SAYS-1** restates `booking_apply` and `booking_fulfil`: keep both, marked. A loss ends a collection as it ends a stop. Its undo of a list must name the step `collect`. **KIND-COUNT-1** counts what is free: a collected unit is not. **STAGE-BILLS-1:** "all is back" stays the return.
- **At the join** (review, "Join notes"): `staff_member_closed_part` and `staff_part_waits` take the newest text and the marked lines of 0348; reader 256, the shards and the migration get new numbers.
- `test/fixtures/company-rule-pins.json`: three hashes of offers and words taken again, because Customize offers one choice more; the hashes of the designs themselves did not move.

## Controls
`test/evidence/RENT-STOPS-1.expected-red.json`, 10: down time ends for good, planned stop lost (twice), stop after the collection, charged again on the truck, the correction reaches the hand-over, the correction without its right, the place told without the right and to another company, a loss before the collection. 58 older controls point at the text as it stands now.

## Gates
No Docker here: PostgreSQL 16 beside the tests, three files at a time.
- Typecheck, eslint, prettier, boundaries, app release, `regen-shared --check`, schema snapshot, expected-red validate: green.
- **Own files:** `rent-stops-money` 7, `-moments` 13, `-jobs` 8, `-stock` 5, `-bills` 4, `-readings` 3, `-together` 5, `-lost` 1, unit `rent-stops-customize` 7: all pass.
- **Unit:** 7,217 tests; 22 failed in the full run. Fourteen were pins or slips of this piece and are put right; seven ran out of time or memory beside other work and one refused a tree with open changes. Every such file passes alone.
- **Compiler, integration, architecture, agent:** pass, but `performance-budget` (2, needs an idle machine), and 6 that need Docker or a user other than root: `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 2.
- **Controls:** 10 of 10 red and restored, one by one. The older ones were pointed again and validated, not run again.
- **Neighbour PostgreSQL files:** 134 files with this piece's own, 757 tests, all pass on their last run. Eight files failed once or more before that: four ran out of time or memory beside others and pass alone, three ran while the code under them was changed, and one is the next point. About 72 of the 134 ran before the four cures of the review; of those the stops, the pauses, the corrections, `lost-unit` and `lost-unit-dates` ran again after them.
- `hire-corrections-edges` failed twice here and passed on the base: it moves a hand-over back by one second, and fails when the unit was in stock for less (measured: 983 ms on the base, 1,356 ms here). Nothing of this piece is in that path; the test waits 1.2 seconds now, as it does elsewhere.
- **After the acceptance, one line of type and no behaviour:** `billing-quote.ts` had its own copy of the shape that the page sends and did not know the new `stop`, so the typecheck was red at 212e007a6. It reads the one declaration now; `rent-stops-moments` and `hire-corrections-dates` ran again.

## Filed
- An advance fee of a written plan runs on during a stop, as today.
- `STEPS-1` control `step-edges-approval-only-rehearsed` names 0268, whose function later migrations replaced: it was so before this piece.
- In 2026 Alberta stays on summer time, so the change of the clock is proven on 8 March 2026 (23 hours are one day, 23.5 are two).

## Test it yourself
1. Customize, the booking of your machine: "Stop the charge before the return", then "It is collected before it is back". Keep or change the three names.
2. Hand a machine over at 30.00 a day. On day 8 press "Stop the charge", on day 9 "Collected". The machine's page says "On its way back"; nobody else can book it. On day 10 press Return: "Yard", and the bill is 240.00.
3. Press "Correct when its charge stopped", give a reason and day 7: the next bill has the difference, or the page says what to credit.
4. For a job: a type "Collection" with a day and a button on the hire; then "A record that follows", "It is needed on the day the charge stops for". Each stop now plans one, moves it and calls it off.
